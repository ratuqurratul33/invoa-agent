use super::*;
use crate::{
    invoices,
    master_data::{cash, inventory},
    transaction::Outcome,
};
enum Write {
    Purchase(inventory::ValidatedPurchase),
    Expense(cash::Expense),
    Invoice(Box<invoices::Command>, &'static str),
}
pub(super) struct Preview {
    pub stored: Value,
    write: Write,
}
impl Preview {
    pub fn plan(&self, id: &str, v: i32, status: &str) -> Value {
        let mut draft = self.stored["draft"].clone();
        draft["id"] = json!(id);
        draft["version"] = json!(v);
        draft["status"] = json!(status);
        draft
    }
    pub async fn execute(
        self,
        c: &mut PgConnection,
        scope: &ProfileScope,
    ) -> Result<Outcome, Error> {
        let p = scope.profile_id();
        match self.write {
            Write::Purchase(req) => inventory::record_purchase(c, scope, req, "ai").await,
            Write::Expense(e) => cash::record(c, p, e, "ai").await,
            Write::Invoice(cmd, path) => invoices::execute(c, p, p, path, *cmd, "ai").await,
        }
    }
}
async fn lookup(c: &mut PgConnection, p: &str, sql: &str, id: &Value) -> Result<Value, Error> {
    sqlx::query_scalar(sql)
        .bind(p)
        .bind(string(id)?)
        .fetch_optional(c)
        .await?
        .ok_or_else(missing)
}
fn number(v: &Value) -> Result<i64, Error> {
    v.as_i64().ok_or_else(invalid)
}
pub(super) async fn build(
    c: &mut PgConnection,
    p: &str,
    name: &str,
    a: Value,
) -> Result<Preview, Error> {
    let today: String =
        sqlx::query_scalar("SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date::text")
            .fetch_one(&mut *c)
            .await?;
    let date = a["transaction_date"].as_str().unwrap_or(&today);
    let fmt = time::format_description::parse_borrowed::<2>("[year]-[month]-[day]")
        .map_err(|_| invalid())?;
    time::Date::parse(date, &fmt).map_err(|_| invalid())?;
    let mut snapshot = json!({"date":date});
    let account = &a["cash_account"];
    let before = if name == "prepare_invoice_draft" {
        sqlx::query_scalar::<_,i64>("SELECT coalesce(sum(balance_rp),0)::bigint FROM cash_accounts WHERE profile_id=$1 AND is_active").bind(p).fetch_one(&mut *c).await?
    } else {
        snapshot["account"]=lookup(c,p,"SELECT jsonb_build_object('name',name,'type',account_type,'balance',balance_rp) FROM cash_accounts WHERE profile_id=$1 AND id=$2 AND is_active FOR UPDATE",account).await?;
        number(&snapshot["account"]["balance"])?
    };
    let mut impact = json!({"cash_before_rp":before,"requires_separate_hpp_approval":false});
    let mut details = Vec::new();
    if let Some(s) = snapshot["account"]["name"].as_str() {
        details.push(s.to_owned())
    }
    let (write, title, amount) = match name {
        "prepare_purchase_draft" => {
            let ing = &a["ingredient_id"];
            let item=lookup(c,p,"SELECT jsonb_build_object('name',name,'stock',stock_base,'unit',base_unit,'base',base_unit_price_rp,'latest',latest_purchase_price_rp,'version',price_version) FROM ingredients WHERE profile_id=$1 AND id=$2 AND is_active FOR UPDATE",ing).await?;
            let unit = string(&a["unit"])?;
            let (base, factor) = match unit {
                "kg" => ("g", 1000),
                "l" => ("ml", 1000),
                u => (u, 1),
            };
            if item["unit"] != base {
                return Err(invalid());
            }
            let qty = sqlx::query_scalar::<_, Value>(
                "SELECT to_jsonb(trim_scale($1::text::numeric*$2::int))",
            )
            .bind(a["quantity"].to_string())
            .bind(factor)
            .fetch_one(&mut *c)
            .await?;
            if !a["supplier_id"].is_null() {
                let supplier=lookup(c,p,"SELECT to_jsonb(name) FROM partners WHERE profile_id=$1 AND id=$2 AND is_active AND role IN ('supplier','both') FOR SHARE",&a["supplier_id"]).await?;
                details.push(string(&supplier)?.to_string());
                snapshot["supplier"] = supplier;
            }
            let amount = number(&a["total_price_rp"])?;
            let req = inventory::parse_purchase(
                &json!({"cash_account_id":account,"date":date,"title":a["note"],"supplier_id":a["supplier_id"],"items":[{"ingredient_id":ing,"qty_base":qty,"total_price_rp":amount}]}),
            )?;
            impact["stock_before_base"] = item["stock"].clone();
            impact["stock_after_base"] = sqlx::query_scalar::<_, Value>(
                "SELECT to_jsonb($1::text::numeric+$2::text::numeric)",
            )
            .bind(item["stock"].to_string())
            .bind(qty.to_string())
            .fetch_one(&mut *c)
            .await?;
            impact["stock_unit"] = json!(base);
            impact["requires_separate_hpp_approval"] = json!(true);
            details.push(format!(
                "{} {} {}",
                a["quantity"],
                unit,
                string(&item["name"])?
            ));
            snapshot["ingredient"] = item;
            (Write::Purchase(req), "Pembelian bahan", amount)
        }
        "prepare_expense_draft" => {
            let e=cash::parse(&json!({"title":a["title"],"date":date,"cash_account_id":account,"amount_rp":a["amount_rp"]})).ok_or_else(invalid)?;
            details.push(string(&a["title"])?.to_owned());
            (Write::Expense(e), "Pengeluaran", number(&a["amount_rp"])?)
        }
        "prepare_invoice_draft" | "prepare_cash_sale_draft" => {
            let paid = name == "prepare_cash_sale_draft";
            let path = if paid {
                "invoices/cash-sale"
            } else {
                "invoices"
            };
            let buyer=lookup(c,p,"SELECT to_jsonb(name) FROM partners WHERE profile_id=$1 AND id=$2 AND is_active AND role IN ('customer','both') FOR SHARE",&a["customer_id"]).await?;
            details.push(string(&buyer)?.to_owned());
            snapshot["buyer"] = buyer;
            let mut lines = vec![];
            let mut stocks = vec![];
            for l in a["items"].as_array().ok_or_else(invalid)? {
                let id = &l["menu_id"];
                let menu=lookup(c,p,"SELECT jsonb_build_object('name',name,'price',selling_price_rp,'version',price_version) FROM menu_items WHERE profile_id=$1 AND id=$2 AND is_available FOR SHARE",id).await?;
                let rows=sqlx::query_scalar::<_,Value>("SELECT jsonb_build_array(i.id,i.stock_base,i.price_version,i.is_active,r.qty_base,m.portions_per_menu,b.batch_portions,b.is_active) FROM menu_compositions m JOIN recipe_components b ON b.id=m.recipe_component_id JOIN recipe_lines r ON r.recipe_component_id=b.id JOIN ingredients i ON i.id=r.ingredient_id WHERE m.profile_id=$1 AND m.menu_item_id=$2 ORDER BY i.id,b.id FOR UPDATE OF i FOR SHARE OF r,m,b").bind(p).bind(string(id)?).fetch_all(&mut *c).await?;
                stocks.push(rows);
                let discount = l["discount_rp_per_item"].as_i64().unwrap_or(0);
                details.push(format!(
                    "{} x {} @Rp{} (diskon Rp{})",
                    l["qty"],
                    string(&menu["name"])?,
                    menu["price"],
                    discount
                ));
                lines.push(json!({"menu_id":id,"quantity":l["qty"],"unit_price_rp":menu["price"],"price_version":menu["version"],"discount_source":if discount>0{"manual"}else{"none"},"discount_rp":discount}));
            }
            snapshot["stocks"] = json!(stocks);
            let tax:Value=sqlx::query_scalar("SELECT jsonb_build_object('name',default_tax_name,'enabled',default_tax_enabled,'rate',default_tax_rate_pct) FROM business_profiles WHERE id=$1").bind(p).fetch_one(&mut *c).await?;
            if !a["tax_name"].is_null() && a["tax_name"] != tax["name"] {
                return Err(invalid());
            }
            let mut body = json!({"customer_id":a["customer_id"],"items":lines});
            if !a["tax_rate_pct"].is_null() {
                body["tax"] = json!({"enabled":true,"rate_pct":a["tax_rate_pct"]})
            } else if tax["enabled"] == true {
                body["tax"] = json!({"enabled":true,"rate_pct":tax["rate"]})
            }
            snapshot["tax"] = tax;
            snapshot["lines"] = body["items"].clone();
            if paid {
                if snapshot["account"]["type"] != "cash" {
                    return Err(invalid());
                }
                body["cash_account_id"] = account.clone();
                body["payment_method"] = json!("TUNAI")
            } else {
                let due = string(&a["due_date"])?;
                body["due_at"] = json!(format!("{due}T00:00:00+07:00"));
                details.push(format!("Jatuh tempo {due}"))
            }
            let cmd = invoices::parse(path, &body)?;
            let invoices::Command::Sale(_, _, _, _, ref totals) = cmd else {
                return Err(invalid());
            };
            let amount = totals.total;
            details.push(format!("Pajak Rp{}", totals.tax));
            (
                Write::Invoice(Box::new(cmd), path),
                if paid {
                    "Penjualan tunai"
                } else {
                    "Invoice belum dibayar"
                },
                amount,
            )
        }
        _ => return Err(invalid()),
    };
    let delta = match name {
        "prepare_invoice_draft" => 0,
        "prepare_cash_sale_draft" => amount,
        _ => -amount,
    };
    let after = before.checked_add(delta).ok_or_else(invalid)?;
    if after < 0 && delta < 0 {
        return Err(Error::Rejected(
            S::CONFLICT,
            "INSUFFICIENT_CASH",
            "Saldo tidak cukup.",
        ));
    }
    impact["cash_after_rp"] = json!(after);
    if let Some(note) = a["note"].as_str() {
        details.push(note.to_owned())
    }
    let mut draft = json!({"action":name,"title":title,"summary":format!("{} · {} · Rp{}",date,details.join(" · "),amount),"amount_rp":amount,"impact":impact,"payload":a,"steps":[{"tool":name,"label":"Validasi transaksi","source":"Database profil aktif","status":"done"}]});
    if name == "prepare_purchase_draft" {
        draft["quantity"] = a["quantity"].clone();
        draft["unit"] = a["unit"].clone()
    }
    Ok(Preview {
        stored: json!({"args":a,"snapshot":snapshot,"draft":draft}),
        write,
    })
}
