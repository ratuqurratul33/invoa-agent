use super::*;
use input::{Pay, Sale, Totals};
use sqlx::{PgConnection, Row};

// The common mutation handler holds the business profile lock through commit.
// Numbers are never freed on cancellation. Ignore non-numeric imported suffixes.
async fn number(c: &mut PgConnection, p: &str, date: &str, receipt: bool) -> Result<String, Error> {
    let prefix = if receipt {
        "KWT".to_string()
    } else {
        sqlx::query_scalar("SELECT invoice_prefix FROM business_profiles WHERE id=$1")
            .bind(p)
            .fetch_one(&mut *c)
            .await?
    };
    let stem = format!(
        "{}-{}-",
        prefix,
        date.get(..7).ok_or_else(invalid)?.replace('-', "")
    );
    let source = if receipt {
        "receipt_number FROM receipts"
    } else {
        "invoice_number FROM invoices"
    };
    let q=format!("SELECT coalesce(max(suffix::bigint),0)+1 FROM (SELECT substr(n,length($2)+1) suffix FROM (SELECT {source} WHERE profile_id=$1) t(n) WHERE starts_with(n,$2)) s WHERE suffix ~ '^[0-9]{{1,17}}$'");
    let seq: i64 = sqlx::query_scalar(&q)
        .bind(p)
        .bind(&stem)
        .fetch_one(c)
        .await?;
    Ok(format!("{stem}{seq:04}"))
}
#[allow(clippy::too_many_arguments)]
async fn insert(
    channel: &str,
    c: &mut PgConnection,
    p: &str,
    id: &str,
    s: &Sale,
    issue: &str,
    due: &str,
    t: &Totals,
) -> Result<Value, Error> {
    let no = number(c, p, issue, false).await?;
    sqlx::query("INSERT INTO invoices(id,profile_id,invoice_number,customer_id,status,issue_date,due_date,subtotal_rp,discount_total_rp,tax_name,tax_rate_pct,tax_base_rp,tax_amount_rp,total_rp,source_channel)
 SELECT $1,$2,$3,$4,'draft',$5::text::date,$6::text::date,$7,$8,CASE WHEN $9::bigint>0 THEN b.default_tax_name END,$9::bigint/100.0,$10,$11,$12,$13
 FROM business_profiles b JOIN partners a ON a.profile_id=b.id WHERE b.id=$2 AND a.id=$4 AND a.is_active AND a.role IN ('customer','both') RETURNING id")
 .bind(id).bind(p).bind(no).bind(&s.customer_id).bind(issue).bind(due).bind(t.subtotal).bind(t.discount).bind(t.rate).bind(t.subtotal-t.discount).bind(t.tax).bind(t.total).bind(channel).fetch_one(&mut *c).await?;
    let mut versions = json!({});
    for l in &s.items {
        let menu=sqlx::query("SELECT name,price_version,selling_price_rp FROM menu_items WHERE profile_id=$1 AND id=$2 AND is_available FOR SHARE").bind(p).bind(&l.menu_id).fetch_one(&mut *c).await?;
        if menu.try_get::<i32, _>("price_version")? != l.price_version
            || menu.try_get::<i64, _>("selling_price_rp")? != l.unit_price_rp
        {
            return Err(stale());
        }
        versions[&l.menu_id] = json!(l.price_version);
        if let Some(campaign) = &l.campaign_id {
            let amount:i64=sqlx::query_scalar("SELECT i.discount_amount_rp FROM campaign_items i JOIN campaigns a ON a.profile_id=i.profile_id AND a.id=i.campaign_id WHERE i.profile_id=$1 AND i.menu_item_id=$2 AND a.id=$3 AND a.status='active' AND $4::text::date BETWEEN a.start_date AND a.end_date AND (now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN a.start_date AND a.end_date FOR SHARE").bind(p).bind(&l.menu_id).bind(campaign).bind(issue).fetch_one(&mut *c).await?;
            if amount != l.discount_rp {
                return Err(stale());
            }
        }
        sqlx::query("INSERT INTO invoice_lines(id,profile_id,invoice_id,menu_item_id,item_name_snapshot,qty,unit_price_rp,line_subtotal_rp,campaign_id,discount_source,discount_amount_rp,line_total_rp)
 VALUES(gen_random_uuid()::text,$1,$2,$3,$4,$5::bigint,$6,$7,$8,$9,$10,$11)")
 .bind(p).bind(id).bind(&l.menu_id).bind(menu.try_get::<String,_>("name")?).bind(l.quantity).bind(l.unit_price_rp).bind(l.quantity*l.unit_price_rp).bind(&l.campaign_id).bind(&l.discount_source).bind(l.quantity*l.discount_rp).bind(l.quantity*(l.unit_price_rp-l.discount_rp)).execute(&mut *c).await?;
    }
    Ok(versions)
}

async fn issue(c: &mut PgConnection, p: &str, id: &str, stored: bool) -> Result<(), Error> {
    if stored {
        // Draft price versions were recorded atomically in its creation audit.
        let valid: bool = sqlx::query_scalar(include_str!("draft.sql"))
            .bind(p)
            .bind(id)
            .fetch_one(&mut *c)
            .await?;
        if !valid {
            return Err(stale());
        }
        sqlx::query("UPDATE invoices SET issue_date=(now() AT TIME ZONE 'Asia/Jakarta')::date WHERE profile_id=$1 AND id=$2").bind(p).bind(id).execute(&mut *c).await?;
    }
    let usage: Option<Value> = sqlx::query_scalar(include_str!("usage.sql"))
        .bind(p)
        .bind(id)
        .fetch_one(&mut *c)
        .await?;
    let usage = usage.ok_or(Error::Rejected(
        StatusCode::BAD_REQUEST,
        "RECIPE_REQUIRED",
        "Setiap menu perlu resep dan bahan aktif.",
    ))?;
    sqlx::query("SELECT apply_invoice_stock($1,$2,'issue',$3)")
        .bind(p)
        .bind(id)
        .bind(usage)
        .execute(c)
        .await
        .map_err(|e| {
            if e.as_database_error()
                .is_some_and(|d| d.code().as_deref() == Some("23514"))
            {
                Error::Rejected(
                    StatusCode::CONFLICT,
                    "VALIDATION_ERROR",
                    "Periksa stok dan kuantitas bahan.",
                )
            } else {
                e.into()
            }
        })?;
    Ok(())
}

async fn pay(
    c: &mut PgConnection,
    p: &str,
    id: &str,
    pay: Pay,
    channel: &str,
) -> Result<Value, Error> {
    let account = &pay.cash_account_id;
    let kind = match pay.payment_method.as_str() {
        "TUNAI" => "cash",
        "TRANSFER" => "bank",
        "EWALLET" => "ewallet",
        _ => return Err(invalid()),
    };
    let amount:i64=sqlx::query_scalar("UPDATE invoices SET status='paid',updated_at=now() WHERE profile_id=$1 AND id=$2 AND status='unpaid' AND total_rp>0 RETURNING total_rp").bind(p).bind(id).fetch_optional(&mut *c).await?.ok_or_else(stale)?;
    let balance:i64=sqlx::query_scalar("UPDATE cash_accounts SET balance_rp=balance_rp+$3,updated_at=now() WHERE profile_id=$1 AND id=$2 AND is_active AND account_type=$4 RETURNING balance_rp").bind(p).bind(account).bind(amount).bind(kind).fetch_one(&mut *c).await?;
    let payment = Uuid::new_v4().to_string();
    let receipt = Uuid::new_v4().to_string();
    let date:String=sqlx::query_scalar("INSERT INTO payments(id,profile_id,invoice_id,cash_account_id,amount_rp,payment_method,paid_at) VALUES($1,$2,$3,$4,$5,$6,$7::text::timestamptz) RETURNING (paid_at AT TIME ZONE 'Asia/Jakarta')::date::text").bind(&payment).bind(p).bind(id).bind(account).bind(amount).bind(&pay.payment_method).bind(&pay.paid_at).fetch_one(&mut *c).await?;
    sqlx::query("INSERT INTO cash_movements(id,profile_id,cash_account_id,direction,amount_rp,source_type,source_id,source_channel,occurred_at) VALUES(gen_random_uuid()::text,$1,$2,'in',$3,'payment',$4,$6,$5::text::timestamptz)").bind(p).bind(account).bind(amount).bind(&payment).bind(&pay.paid_at).bind(channel).execute(&mut *c).await?;
    let no = number(c, p, &date, true).await?;
    sqlx::query("INSERT INTO receipts(id,profile_id,payment_id,receipt_number,issued_at) VALUES($1,$2,$3,$4,$5::text::timestamptz)").bind(&receipt).bind(p).bind(&payment).bind(&no).bind(&pay.paid_at).execute(c).await?;
    Ok(
        json!({"payment_id":payment,"receipt_id":receipt,"receipt_number":no,"amount_rp":amount,"balance_rp":balance}),
    )
}
async fn state(c: &mut PgConnection, p: &str, id: &str) -> Result<Value, Error> {
    Ok(sqlx::query_scalar("SELECT jsonb_build_object('invoice_id',id,'number',invoice_number,'status',status,'subtotal_rp',subtotal_rp,'discount_rp',discount_total_rp,'tax_rp',tax_amount_rp,'total_rp',total_rp,'delivered_at',delivered_at,'is_historical',is_historical) FROM invoices WHERE profile_id=$1 AND id=$2 FOR UPDATE").bind(p).bind(id).fetch_one(c).await?)
}
pub(crate) async fn execute(
    c: &mut PgConnection,
    p: &str,
    target: &str,
    resource: &str,
    command: Command,
    channel: &str,
) -> Result<Outcome, Error> {
    let mut extra = json!({});
    let (id, before) = if let Command::Sale(mut s, payment, issued, due, mut t) = command {
        if s.needs_default() {
            let rate=sqlx::query_scalar::<_,Value>("SELECT to_jsonb(default_tax_rate_pct) FROM business_profiles WHERE id=$1 AND default_tax_enabled")
                .bind(p).fetch_optional(&mut *c).await?;
            if let Some(Value::Number(rate)) = rate {
                t = input::with_default(&mut s, rate)?;
            }
        }
        let id = Uuid::new_v4().to_string();
        let versions = insert(channel, c, p, &id, &s, &issued, &due, &t).await?;
        if resource == "invoices/drafts" {
            extra["price_versions"] = versions;
        } else {
            issue(c, p, &id, false).await?;
        }
        if let Some(payment) = payment {
            extra = pay(c, p, &id, payment, channel).await?;
        }
        (id, None)
    } else {
        let old = state(c, p, target).await?;
        if old["is_historical"] == true && !matches!(&command, Command::Pay(_)) {
            return Err(stale());
        }
        let status = old["status"].as_str().ok_or_else(invalid)?;
        let delivered = !old["delivered_at"].is_null();
        match command {
            Command::Issue if status == "draft" => issue(c, p, target, true).await?,
            Command::Pay(payment) if status == "unpaid" => {
                extra = pay(c, p, target, payment, channel).await?
            }
            Command::Deliver if matches!(status, "unpaid" | "paid") && !delivered => {
                sqlx::query("UPDATE invoices SET delivered_at=now(),updated_at=now() WHERE profile_id=$1 AND id=$2").bind(p).bind(target).execute(&mut *c).await?;
            }
            Command::Cancel if matches!(status, "draft" | "unpaid") && !delivered => {
                sqlx::query("SELECT apply_invoice_stock($1,$2,'cancel',NULL)")
                    .bind(p)
                    .bind(target)
                    .execute(&mut *c)
                    .await?;
            }
            _ => return Err(stale()),
        }
        (target.to_owned(), Some(old))
    };
    let mut data = state(c, p, &id).await?;
    data.as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    Ok(Outcome {
        kind: "invoices",
        entity: id,
        before,
        data,
    })
}
