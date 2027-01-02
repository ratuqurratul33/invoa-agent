use super::{input, success, write, ResolvedProfile};
use crate::{
    errors::{self, Failure},
    state::AppState,
    transaction::{Error, Outcome},
};
use axum::{
    extract::{rejection::QueryRejection, Query, State},
    http::StatusCode,
    Extension, Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{PgConnection, Row};
use time::Date;
use uuid::Uuid;

fn invalid() -> Error {
    Error::Rejected(
        StatusCode::BAD_REQUEST,
        "VALIDATION_ERROR",
        "Periksa nama, periode, harga menu, atau pengaturan pajak.",
    )
}
fn date(s: &str) -> Option<Date> {
    let fmt = time::format_description::parse_borrowed::<2>("[year]-[month]-[day]").ok()?;
    Date::parse(s, &fmt)
        .ok()
        .filter(|d| d.year() > 0 && s.len() == 10)
}
const TAX:&str="SELECT jsonb_build_object('tax_enabled',default_tax_enabled,'tax_pct',default_tax_rate_pct,'tax_name',default_tax_name) FROM business_profiles WHERE id=$1";

pub(super) async fn tax(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
) -> Result<Json<Value>, Failure> {
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let v = sqlx::query_scalar(TAX)
        .bind(scope.profile_id())
        .fetch_one(pool)
        .await
        .map_err(|e| errors::database(id, e))?;
    Ok(success(id, v))
}
pub(super) async fn campaigns(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
) -> Result<Json<Value>, Failure> {
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let rows=sqlx::query_scalar::<_,Value>("SELECT jsonb_build_object('id',c.id,'name',c.name,'menu_id',i.menu_item_id,'discount_rp',i.discount_amount_rp,
 'start_date',c.start_date,'end_date',c.end_date,'active',c.status='active','status',
 CASE WHEN c.status='ended' OR today>c.end_date THEN 'ended' WHEN c.status='draft' THEN 'inactive'
 WHEN today<c.start_date THEN 'scheduled' ELSE 'active' END)
 FROM campaigns c JOIN campaign_items i ON (i.profile_id,i.campaign_id)=(c.profile_id,c.id)
 CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS today) d
 WHERE c.profile_id=$1 ORDER BY c.start_date DESC,c.id,i.id")
 .bind(scope.profile_id()).fetch_all(pool).await.map_err(|e|errors::database(id,e))?;
    Ok(success(id, json!({"items":rows})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Filter {
    page: Option<u32>,
    limit: Option<u32>,
    start_date: Option<String>,
    end_date: Option<String>,
    action: Option<String>,
}
pub(super) async fn audit(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
    query: Result<Query<Filter>, QueryRejection>,
) -> Result<Json<Value>, Failure> {
    let bad = || {
        errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Filter audit tidak valid.",
        )
    };
    let Query(q) = query.map_err(|_| bad())?;
    let page = q.page.unwrap_or(1);
    let limit = q.limit.unwrap_or(20);
    if page == 0
        || !(1..=100).contains(&limit)
        || [&q.start_date, &q.end_date]
            .into_iter()
            .flatten()
            .any(|s| date(s).is_none())
        || q.start_date
            .as_ref()
            .zip(q.end_date.as_ref())
            .is_some_and(|(a, b)| a > b)
        || q.action
            .as_ref()
            .is_some_and(|s| s.trim().is_empty() || !input::safe(s))
    {
        return Err(bad());
    }
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let v = sqlx::query_scalar::<_, Value>(include_str!("audit.sql"))
        .bind(scope.profile_id())
        .bind(q.start_date)
        .bind(q.end_date)
        .bind(q.action)
        .bind(i64::from(page))
        .bind(i64::from(limit))
        .fetch_one(pool)
        .await
        .map_err(|e| errors::database(id, e))?;
    Ok(success(id, v))
}

pub(super) async fn execute(
    c: &mut PgConnection,
    scope: &ResolvedProfile,
    resource: &str,
    create: bool,
    target: &str,
    mut body: Value,
) -> Result<Outcome, Error> {
    let p = scope.profile_id();
    if resource == "campaigns" {
        return campaign(c, p, create, target, body).await;
    }
    let before = sqlx::query_scalar::<_, Value>(TAX)
        .bind(p)
        .fetch_one(&mut *c)
        .await?;
    let fields = body.as_object_mut().ok_or_else(invalid)?;
    if fields.is_empty() || fields.values().any(Value::is_null) {
        return Err(invalid());
    }
    let enabled = fields
        .remove("tax_enabled")
        .map(|v| v.as_bool().ok_or_else(invalid))
        .transpose()?;
    let pct = fields
        .remove("tax_pct")
        .map(|v| {
            let s = v.as_number().ok_or_else(invalid)?.to_string();
            if !s.bytes().all(|b| b.is_ascii_digit() || b == b'.')
                || s.split_once('.').is_some_and(|(_, frac)| frac.len() > 2)
                || v.as_f64().is_none_or(|n| !(0.0..=100.0).contains(&n))
            {
                return Err(invalid());
            }
            Ok(s)
        })
        .transpose()?;
    if !fields.is_empty() {
        if resource != "settings" || fields.contains_key("default_tax_enabled") {
            return Err(invalid());
        }
        let change = input::parse("profile", false, body).ok_or_else(invalid)?;
        write::apply(c, scope, p, change, false).await?;
    }
    sqlx::query("UPDATE business_profiles SET default_tax_enabled=coalesce($2,default_tax_enabled),default_tax_rate_pct=coalesce($3::text::numeric,default_tax_rate_pct),updated_at=now() WHERE id=$1")
 .bind(p).bind(enabled).bind(pct).execute(&mut *c).await?;
    let data = sqlx::query_scalar(TAX).bind(p).fetch_one(c).await?;
    Ok(Outcome {
        kind: "settings",
        entity: p.to_owned(),
        before: Some(before),
        data,
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Promo {
    name: String,
    menu_id: String,
    discount_rp: i64,
    start_date: String,
    end_date: String,
    active: bool,
}

async fn campaign(
    c: &mut PgConnection,
    p: &str,
    create: bool,
    target: &str,
    mut body: Value,
) -> Result<Outcome, Error> {
    // write::handle locks the profile before this check, including on concurrent creates.
    let id = if create {
        Uuid::new_v4().to_string()
    } else {
        target.to_owned()
    };
    let mut before = None;
    let mut item_id = Uuid::new_v4().to_string();
    if create {
        body.as_object_mut()
            .ok_or_else(invalid)?
            .entry("active")
            .or_insert(json!(true));
    } else {
        let rows=sqlx::query("SELECT i.id,jsonb_build_object('name',a.name,'menu_id',i.menu_item_id,'discount_rp',i.discount_amount_rp,'start_date',a.start_date,'end_date',a.end_date,'active',a.status='active') AS prior
 FROM campaigns a JOIN campaign_items i ON (a.profile_id,a.id)=(i.profile_id,i.campaign_id)
 WHERE a.profile_id=$1 AND a.id=$2 FOR UPDATE").bind(p).bind(&id).fetch_all(&mut *c).await?;
        let row = rows.first().ok_or(sqlx::Error::RowNotFound)?;
        if rows.len() != 1 {
            return Err(invalid());
        }
        item_id = row.try_get("id")?;
        let mut prior: Value = row.try_get("prior")?;
        before = Some(prior.clone());
        let fields = body.as_object_mut().ok_or_else(invalid)?;
        fields.remove("id");
        if fields.is_empty() {
            return Err(invalid());
        }
        prior.as_object_mut().ok_or_else(invalid)?.append(fields);
        body = prior;
    }
    let v: Promo = serde_json::from_value(body.clone()).map_err(|_| invalid())?;
    if v.name.trim().is_empty()
        || v.name.chars().count() > 120
        || v.menu_id.is_empty()
        || v.discount_rp < 100
        || date(&v.start_date).ok_or_else(invalid)? > date(&v.end_date).ok_or_else(invalid)?
    {
        return Err(invalid());
    }
    if create
        || v.active
        || before
            .as_ref()
            .is_some_and(|old| old["menu_id"] != v.menu_id || old["discount_rp"] != v.discount_rp)
    {
        let price=sqlx::query_scalar::<_,i64>("SELECT selling_price_rp FROM menu_items WHERE profile_id=$1 AND id=$2 AND is_available FOR SHARE").bind(p).bind(&v.menu_id).fetch_one(&mut *c).await?;
        if v.discount_rp > price {
            return Err(invalid());
        }
    }
    if v.active && sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT 1 FROM campaigns a JOIN campaign_items i ON (a.profile_id,a.id)=(i.profile_id,i.campaign_id)
 WHERE a.profile_id=$1 AND i.menu_item_id=$2 AND a.id<>$3 AND a.status='active'
 AND a.start_date<=$5::text::date AND a.end_date>=$4::text::date)")
 .bind(p).bind(&v.menu_id).bind(&id).bind(&v.start_date).bind(&v.end_date).fetch_one(&mut *c).await?{
 return Err(Error::Rejected(StatusCode::CONFLICT,"CAMPAIGN_OVERLAP","Periode promo menu ini bertabrakan dengan campaign lain."))
 }
    let status = if v.active { "active" } else { "draft" };
    let sql = if create {
        "INSERT INTO campaigns(profile_id,id,name,start_date,end_date,status) VALUES($1,$2,$3,$4::text::date,$5::text::date,$6)"
    } else {
        "UPDATE campaigns SET name=$3,start_date=$4::text::date,end_date=$5::text::date,status=$6,updated_at=now() WHERE profile_id=$1 AND id=$2"
    };
    sqlx::query(sql)
        .bind(p)
        .bind(&id)
        .bind(v.name)
        .bind(v.start_date)
        .bind(v.end_date)
        .bind(status)
        .execute(&mut *c)
        .await?;
    let sql = if create {
        "INSERT INTO campaign_items(profile_id,id,campaign_id,menu_item_id,discount_amount_rp) VALUES($1,$2,$3,$4,$5)"
    } else {
        "UPDATE campaign_items SET menu_item_id=$4,discount_amount_rp=$5 WHERE profile_id=$1 AND id=$2 AND campaign_id=$3"
    };
    sqlx::query(sql)
        .bind(p)
        .bind(item_id)
        .bind(&id)
        .bind(v.menu_id)
        .bind(v.discount_rp)
        .execute(c)
        .await?;
    body["id"] = json!(id);
    Ok(Outcome {
        kind: "campaigns",
        entity: id,
        before,
        data: body,
    })
}
