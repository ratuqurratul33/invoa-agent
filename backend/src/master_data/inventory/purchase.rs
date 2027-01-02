use super::{invalid, Error, Outcome, ResolvedProfile};
use crate::master_data::input::decimal;
use axum::http::StatusCode;
use invoa_hpp_calculator::{unit_price_per_base_scaled, Unit, PRICE_SCALE};
use serde::Deserialize;
use serde_json::{json, Number, Value};
use sqlx::PgConnection;
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Purchase {
    cash_account_id: String,
    supplier_id: Option<String>,
    date: String,
    title: Option<String>,
    receipt_number: Option<String>,
    amount_rp: Option<i64>,
    items: Vec<Item>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Item {
    ingredient_id: String,
    qty_base: Number,
    total_price_rp: i64,
}

// Only this module can pair validated lines with their computed total.
pub(crate) struct ValidatedPurchase(Purchase, i64);
pub(crate) fn receipt(raw: Option<&str>, supplier: Option<&str>) -> Result<Option<String>, Error> {
    let Some(raw) = raw else { return Ok(None) };
    if !crate::master_data::input::safe(raw) {
        return Err(invalid());
    }
    let value = raw.trim();
    if value.is_empty() {
        return Ok(None);
    }
    if value.len() > 64 || supplier.is_none_or(|s| s.trim().is_empty()) {
        return Err(Error::Rejected(
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Nomor bon maksimal 64 byte dan memerlukan supplier.",
        ));
    }
    Ok(Some(value.to_owned()))
}
pub(crate) fn parse(body: &Value) -> Result<ValidatedPurchase, Error> {
    // Normalize the current manual form to the same items[] contract. A client
    // cannot set a trusted OCR or Agent source, or mix both request shapes.
    let mut payload = body.clone();
    let fields = payload.as_object_mut().ok_or_else(invalid)?;
    // The React form sends an empty selection when no supplier exists.
    if fields.get("supplier_id").and_then(Value::as_str) == Some("") {
        fields.remove("supplier_id");
    }
    if fields.remove("source").is_some_and(|v| v != "MANUAL") {
        return Err(invalid());
    }
    if !fields.contains_key("items") {
        let ingredient = fields.remove("ingredient_id").ok_or_else(invalid)?;
        let quantity = fields.remove("qty_base").ok_or_else(invalid)?;
        let amount = fields.get("amount_rp").ok_or_else(invalid)?;
        let items =
            json!([{"ingredient_id":ingredient,"qty_base":quantity,"total_price_rp":amount}]);
        fields.insert("items".into(), items);
    }
    let mut request: Purchase = serde_json::from_value(payload).map_err(|_| invalid())?;
    request.receipt_number = receipt(
        request.receipt_number.as_deref(),
        request.supplier_id.as_deref(),
    )?;
    let fmt = time::format_description::parse_borrowed::<2>("[year]-[month]-[day]")
        .map_err(|_| invalid())?;
    let parsed = time::Date::parse(&request.date, &fmt).map_err(|_| invalid())?;
    if parsed.year() < 1 {
        return Err(invalid());
    }
    let date = request.date.as_bytes();
    if date.len() != 10
        || !date.iter().enumerate().all(|(i, ch)| {
            if i == 4 || i == 7 {
                *ch == b'-'
            } else {
                ch.is_ascii_digit()
            }
        })
        || request.cash_account_id.trim().is_empty()
        || request
            .supplier_id
            .as_deref()
            .is_some_and(|s| s.trim().is_empty())
        || request.items.is_empty()
    {
        return Err(invalid());
    }
    // Match the unique movement per ingredient and take stock locks in stable order.
    request
        .items
        .sort_by(|a, b| a.ingredient_id.cmp(&b.ingredient_id));
    if request
        .items
        .windows(2)
        .any(|w| w[0].ingredient_id == w[1].ingredient_id)
    {
        return Err(invalid());
    }
    let mut total = 0i64;
    for line in &request.items {
        if line.ingredient_id.trim().is_empty()
            || line.total_price_rp <= 0
            || !decimal(&line.qty_base, 3, true)
        {
            return Err(invalid());
        }
        total = total.checked_add(line.total_price_rp).ok_or_else(invalid)?;
    }
    if request.amount_rp.is_some_and(|v| v != total) {
        return Err(invalid());
    }
    Ok(ValidatedPurchase(request, total))
}

// The caller owns the transaction, authorization, replay and audit. Never read the
// source from the HTTP body. An OCR/Agent caller must first approve its draft.
pub(crate) async fn record_purchase(
    c: &mut PgConnection,
    scope: &ResolvedProfile,
    ValidatedPurchase(req, total): ValidatedPurchase,
    source: &str,
) -> Result<Outcome, Error> {
    if !matches!(source, "manual" | "ocr" | "ai") {
        return Err(invalid());
    }

    let p = scope.profile_id();
    let id = Uuid::new_v4().to_string();
    if let Some(supplier) = &req.supplier_id {
        sqlx::query("SELECT id FROM partners WHERE profile_id=$1 AND id=$2 AND is_active AND role IN ('supplier','both') FOR SHARE")
 .bind(p).bind(supplier).fetch_one(&mut *c).await?;
        // OCR before migration 0008 stored the number in notes. The new index
        // only sees receipts written to receipt_number.
        if let Some(number) = &req.receipt_number {
            let legacy = sqlx::query_scalar::<_, bool>(
                "SELECT EXISTS(SELECT 1 FROM purchases WHERE profile_id=$1 AND supplier_id=$2
                 AND source_channel='ocr' AND receipt_number IS NULL AND lower(btrim(notes))=lower($3))",
            )
            .bind(p)
            .bind(supplier)
            .bind(number)
            .fetch_one(&mut *c)
            .await?;
            if legacy {
                return Err(Error::Rejected(
                    StatusCode::CONFLICT,
                    "DUPLICATE_RECEIPT",
                    "Nomor bon sudah digunakan untuk supplier ini.",
                ));
            }
        }
    }
    let balance = sqlx::query_scalar::<_, i64>(
        "SELECT balance_rp FROM cash_accounts
 WHERE profile_id=$1 AND id=$2 AND is_active FOR UPDATE",
    )
    .bind(p)
    .bind(&req.cash_account_id)
    .fetch_one(&mut *c)
    .await?;
    if balance < total {
        return Err(Error::Rejected(
            StatusCode::CONFLICT,
            "INSUFFICIENT_CASH",
            "Saldo akun kas tidak cukup.",
        ));
    }
    sqlx::query("INSERT INTO purchases(id,profile_id,cash_account_id,supplier_id,purchase_date,total_rp,source_channel,notes,receipt_number)
 VALUES($1,$2,$3,$4,$5::text::date,$6,$7,$8,$9)")
 .bind(&id).bind(p).bind(&req.cash_account_id).bind(&req.supplier_id).bind(&req.date).bind(total).bind(source).bind(req.title).bind(&req.receipt_number).execute(&mut *c).await?;
    let mut items = Vec::new();
    for line in req.items {
        let ing = &line.ingredient_id;
        let unit=sqlx::query_scalar::<_,String>("SELECT base_unit FROM ingredients WHERE profile_id=$1 AND id=$2 AND is_active FOR UPDATE")
 .bind(p).bind(ing).fetch_one(&mut *c).await?;
        let unit = Unit::parse(&unit).map_err(|_| invalid())?;
        let scaled = unit_price_per_base_scaled(
            line.total_price_rp,
            line.qty_base.as_f64().ok_or_else(invalid)?,
            unit,
            unit.base_unit(),
        )
        .map_err(|_| invalid())?;
        if scaled == 0 {
            return Err(invalid());
        }
        let price = format!("{}.{:04}", scaled / PRICE_SCALE, scaled % PRICE_SCALE);
        let qty = line.qty_base.to_string();
        sqlx::query("INSERT INTO purchase_lines(id,profile_id,purchase_id,ingredient_id,qty_base,total_price_rp,unit_price_rp)
 VALUES(gen_random_uuid()::text,$1,$2,$3,$4::text::numeric,$5,$6::text::numeric)")
 .bind(p).bind(&id).bind(ing).bind(&qty).bind(line.total_price_rp).bind(&price).execute(&mut *c).await?;
        let updated=sqlx::query_scalar::<_,Value>("UPDATE ingredients SET stock_base=stock_base+$3::text::numeric,
 latest_purchase_price_rp=$4::text::numeric,updated_at=now() WHERE profile_id=$1 AND id=$2
 RETURNING jsonb_build_object('ingredient_id',id,'stock_base',stock_base,'price_version',price_version,
 'latest_purchase_price_rp',latest_purchase_price_rp)")
 .bind(p).bind(ing).bind(&qty).bind(&price).fetch_one(&mut *c).await?;
        items.push(updated);
        sqlx::query("INSERT INTO stock_movements(id,profile_id,ingredient_id,source_type,source_id,qty_delta_base)
 VALUES(gen_random_uuid()::text,$1,$2,'purchase',$3,$4::text::numeric)")
 .bind(p).bind(ing).bind(&id).bind(&qty).execute(&mut *c).await?;
        sqlx::query("INSERT INTO ingredient_price_histories
 (id,profile_id,ingredient_id,price_kind,unit_price_rp,qty_purchased_base,source_channel,source_ref_id)
 VALUES(gen_random_uuid()::text,$1,$2,'purchase_history',$3::text::numeric,$4::text::numeric,$5,$6)")
 .bind(p).bind(ing).bind(&price).bind(&qty).bind(source).bind(&id).execute(&mut *c).await?;
    }
    sqlx::query("UPDATE cash_accounts SET balance_rp=balance_rp-$3,updated_at=now() WHERE profile_id=$1 AND id=$2")
 .bind(p).bind(&req.cash_account_id).bind(total).execute(&mut *c).await?;
    sqlx::query("INSERT INTO cash_movements(id,profile_id,cash_account_id,direction,amount_rp,source_type,source_id,source_channel,occurred_at)
 VALUES(gen_random_uuid()::text,$1,$2,'out',$3,'purchase',$4,$5,$6::text::date::timestamp AT TIME ZONE 'Asia/Jakarta')")
 .bind(p).bind(&req.cash_account_id).bind(total).bind(&id).bind(source).bind(&req.date).execute(c).await?;
    Ok(Outcome {
        kind: "purchases",
        before: Some(json!({"balance_rp":balance})),
        data: json!({"id":id,"total_rp":total,"balance_rp":balance-total,"items":items,"receipt_number":req.receipt_number}),
        entity: id,
    })
}

#[test]
fn purchase_validation() {
    let manual = json!({"date":"2026-01-02","cash_account_id":"a","source":"MANUAL","supplier_id":"","ingredient_id":"i","qty_base":1.125,"amount_rp":1500});
    assert!(parse(&manual).unwrap().0.supplier_id.is_none());
    assert_eq!(parse(&manual).unwrap().1, 1500);
    let line = json!({"ingredient_id":"i","qty_base":1.125,"total_price_rp":1500});
    let mut body = json!({"date":"2026-01-02","cash_account_id":"a","items":[line]});
    assert_eq!(parse(&body).unwrap().1, 1500);
    for (key, value) in [
        ("receipt_number", json!("bon-1")),
        ("amount_rp", json!(99)),
        ("source", json!("ai")),
        ("items", json!([])),
        ("items", json!([line, line])),
    ] {
        let mut invalid = body.clone();
        invalid[key] = value;
        assert!(parse(&invalid).is_err());
    }
    body["items"][0]["qty_base"] = json!(0.0001);
    assert!(parse(&body).is_err());
}
