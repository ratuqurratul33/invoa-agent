use super::{success, ResolvedProfile};
use crate::{
    errors::{self, Failure},
    state::AppState,
    transaction::{Error, Outcome},
};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Extension, Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::PgConnection;
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Expense {
    title: String,
    cash_account_id: String,
    amount_rp: i64,
    date: String,
    #[serde(default)]
    source: String,
}
pub(crate) fn parse(body: &Value) -> Option<Expense> {
    let e: Expense = serde_json::from_value(body.clone()).ok()?;
    let format = time::format_description::parse_borrowed::<2>("[year]-[month]-[day]").ok()?;
    let date = time::Date::parse(&e.date, &format).ok()?;
    (date.year() > 0
        && e.date.len() == 10
        && !e.cash_account_id.trim().is_empty()
        && !e.title.trim().is_empty()
        && (1..=9007199254740991).contains(&e.amount_rp)
        && (body.get("source").is_none() || e.source == "MANUAL"))
        .then_some(e)
}

pub(crate) async fn record(
    c: &mut PgConnection,
    p: &str,
    e: Expense,
    channel: &str,
) -> Result<Outcome, Error> {
    let balance=sqlx::query_scalar::<_,i64>("SELECT balance_rp FROM cash_accounts WHERE profile_id=$1 AND id=$2 AND is_active FOR UPDATE")
 .bind(p).bind(&e.cash_account_id).fetch_one(&mut *c).await?;
    if balance < e.amount_rp {
        return Err(Error::Rejected(
            StatusCode::CONFLICT,
            "INSUFFICIENT_CASH",
            "Saldo akun kas tidak cukup.",
        ));
    }
    let id = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO expenses(id,profile_id,cash_account_id,title,amount_rp,expense_date,source_channel) VALUES($1,$2,$3,$4,$5,$6::text::date,$7)")
 .bind(&id).bind(p).bind(&e.cash_account_id).bind(&e.title).bind(e.amount_rp).bind(&e.date).bind(channel).execute(&mut *c).await?;
    sqlx::query("UPDATE cash_accounts SET balance_rp=balance_rp-$3, updated_at=now() WHERE profile_id=$1 AND id=$2")
 .bind(p).bind(&e.cash_account_id).bind(e.amount_rp).execute(&mut *c).await?;
    sqlx::query("INSERT INTO cash_movements(id,profile_id,cash_account_id,direction,amount_rp,source_type,source_id,notes,source_channel,occurred_at) VALUES(gen_random_uuid()::text,$1,$2,'out',$3,'expense',$4,$5,$6,$7::text::date::timestamp AT TIME ZONE 'Asia/Jakarta')")
 .bind(p).bind(&e.cash_account_id).bind(e.amount_rp).bind(&id).bind(&e.title).bind(channel).bind(&e.date).execute(c).await?;
    let data = json!({"id":id,"account_id":e.cash_account_id,"title":e.title,"amount_rp":e.amount_rp,"date":e.date,"kind":"operational","source":channel,"is_historical":false});
    Ok(Outcome {
        kind: "expenses",
        entity: id,
        before: None,
        data,
    })
}

pub(super) async fn expenses(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
) -> Result<Json<Value>, Failure> {
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let items = sqlx::query_scalar::<_, Value>(include_str!("expenses.sql"))
        .bind(scope.profile_id())
        .fetch_all(pool)
        .await
        .map_err(|e| errors::database(id, e))?;
    Ok(success(id, json!({"items":items})))
}

pub(super) async fn movements(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
    Path(account): Path<String>,
) -> Result<Json<Value>, Failure> {
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let items=sqlx::query_scalar::<_,Value>("SELECT coalesce(jsonb_agg(jsonb_build_object(
 'id',m.id,'account_id',a.id,'direction',m.direction,'amount_rp',m.amount_rp,
 'label',coalesce(m.notes,m.source_type),'source',m.source_channel,'source_type',m.source_type,
 'ref_id',m.source_id,'created_at',m.occurred_at) ORDER BY m.occurred_at DESC,m.id)
 FILTER(WHERE m.id IS NOT NULL),'[]'::jsonb)
 FROM cash_accounts a LEFT JOIN cash_movements m ON m.profile_id=a.profile_id AND m.cash_account_id=a.id
 WHERE a.profile_id=$1 AND a.id=$2 GROUP BY a.id")
 .bind(scope.profile_id()).bind(account).fetch_one(pool).await.map_err(|e|errors::database(id,e))?;
    Ok(success(id, json!({"items":items})))
}
#[test]
fn manual_expense_validation() {
    let mut e = json!({"title":"Listrik","date":"2024-02-29","amount_rp":500,"cash_account_id":"kas","source":"MANUAL"});
    assert!(parse(&e).is_some());
    for (k, v) in [
        ("amount_rp", json!(0)),
        ("date", json!("2025-02-29")),
        ("source", json!("AI")),
        ("title", json!(" ")),
        ("profile_id", json!("b")),
    ] {
        let old = e[k].clone();
        e[k] = v;
        assert!(parse(&e).is_none());
        e[k] = old;
    }
}
