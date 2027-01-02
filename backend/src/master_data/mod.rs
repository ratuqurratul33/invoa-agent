pub(crate) mod cash;
mod commerce;
#[cfg(test)]
mod http_tests;
pub(crate) mod input;
pub(crate) mod inventory;
mod sql;
mod write;
use axum::{
    extract::Path,
    routing::{patch, post},
};
mod repository;
#[cfg(test)]
pub(crate) mod tests;

use crate::{
    errors::{self, Failure},
    state::AppState,
};
use axum::{
    extract::{rejection::QueryRejection, Query, State},
    http::StatusCode,
    routing::get,
    Extension, Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use invoa_agent_security::auth::ProfileScope as ResolvedProfile;

pub(crate) fn success(id: Uuid, data: Value) -> Json<Value> {
    Json(json!({"success":true,"data":data,"message":"Berhasil.","request_id":id.to_string()}))
}

pub async fn session(
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
) -> Json<Value> {
    success(
        id,
        json!({"user_id":scope.user_id(),"profile_id":scope.profile_id()}),
    )
}

pub async fn profile(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
) -> Result<Json<Value>, Failure> {
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let row=sqlx::query_scalar::<_,Value>("SELECT jsonb_strip_nulls(jsonb_build_object('id',p.id,'name',p.name,'business_phone',p.business_phone,'address',p.address,'invoice_prefix',p.invoice_prefix,
 'default_tax_enabled',p.default_tax_enabled,'default_tax_name',p.default_tax_name,'default_tax_rate_pct',p.default_tax_rate_pct,'currency',p.currency,'owner_name',u.display_name))
 FROM business_profiles p JOIN users u ON u.id=p.owner_user_id WHERE p.id=$1 AND u.id=$2")
 .bind(scope.profile_id()).bind(scope.user_id()).fetch_optional(pool).await.map_err(|e|errors::database(id,e))?.ok_or_else(||errors::failure(id,StatusCode::FORBIDDEN,"FORBIDDEN","Akses profil ditolak."))?;
    Ok(success(id, row))
}

#[derive(Clone, Copy)]
enum Catalog {
    Partners,
    Ingredients,
    Menus,
    Cash,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Filter {
    role: Option<String>,
}

pub fn router() -> Router<AppState> {
    let mut routes = Router::new();
    for (path, catalog) in [
        ("/api/v1/partners", Catalog::Partners),
        ("/api/v1/ingredients", Catalog::Ingredients),
        ("/api/v1/menus", Catalog::Menus),
        ("/api/v1/cash-accounts", Catalog::Cash),
    ] {
        routes = routes.route(path, get(list).layer(Extension(catalog)));
    }
    routes
        .merge(crate::invoices::reads())
        .route("/api/v1/search", get(search))
        .route("/api/v1/settings", get(profile))
        .route("/api/v1/settings/tax", get(commerce::tax))
        .route("/api/v1/campaigns", get(commerce::campaigns))
        .route("/api/v1/audit-logs", get(commerce::audit))
        .route("/api/v1/expenses", get(cash::expenses))
        .route("/api/v1/cash-accounts/{id}/movements", get(cash::movements))
        .route("/api/v1/menus/{id}", get(inventory::detail))
        .route("/api/v1/ingredients/{id}/price-history", get(history))
        .merge(
            Router::new()
                .route("/api/v1/invoices", post(write::handle))
                .route("/api/v1/invoices/drafts", post(write::handle))
                .route("/api/v1/invoices/cash-sale", post(write::handle))
                .route("/api/v1/invoices/{id}/issue", post(write::handle))
                .route("/api/v1/invoices/{id}/deliver", post(write::handle))
                .route("/api/v1/invoices/{id}/cancel", post(write::handle))
                .route("/api/v1/invoices/{id}/payment", post(write::handle))
                .route("/api/v1/expenses", post(write::handle))
                .route("/api/v1/purchases", post(write::handle))
                .route("/api/v1/menus/{id}/hpp-approval", post(write::handle))
                .route("/api/v1/profile", patch(write::handle))
                .route("/api/v1/settings", patch(write::handle))
                .route("/api/v1/settings/tax", patch(write::handle))
                .route(
                    "/api/v1/campaigns",
                    post(write::handle).patch(write::handle),
                )
                .route("/api/v1/partners", post(write::handle).patch(write::handle))
                .route(
                    "/api/v1/ingredients",
                    post(write::handle).patch(write::handle),
                )
                .route("/api/v1/menus", post(write::handle).patch(write::handle))
                .route("/api/v1/menus/recipe", patch(write::handle))
                .route_layer(axum::middleware::from_fn(crate::middleware::require_key)),
        )
}

async fn history(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
    Path(ingredient): Path<String>,
) -> Result<Json<Value>, Failure> {
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    if !input::safe(&ingredient) {
        return Err(errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "ID tidak valid.",
        ));
    }
    let rows=sqlx::query_scalar::<_,Value>("SELECT coalesce(jsonb_agg(jsonb_build_object(
'id',h.id,'ingredient_id',h.ingredient_id,'source_ref_id',h.source_ref_id,'price_kind',h.price_kind,'unit_price_rp',h.unit_price_rp,
'qty_purchased_base',h.qty_purchased_base,'source_channel',h.source_channel,'effective_at',h.effective_at,
'base_price_version',h.base_price_version) ORDER BY h.effective_at DESC,h.id) FILTER (WHERE h.id IS NOT NULL),'[]'::jsonb)
FROM ingredients i LEFT JOIN ingredient_price_histories h ON h.profile_id=i.profile_id AND h.ingredient_id=i.id
WHERE i.profile_id=$1 AND i.id=$2 GROUP BY i.id")
.bind(scope.profile_id()).bind(ingredient).fetch_optional(pool).await.map_err(|e|errors::database(id,e))?
.ok_or_else(||errors::failure(id,StatusCode::NOT_FOUND,"NOT_FOUND","Bahan tidak ditemukan."))?;
    Ok(success(id, json!({"items":rows})))
}

async fn list(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(catalog): Extension<Catalog>,
    profile: Option<Extension<ResolvedProfile>>,
    query: Result<Query<Filter>, QueryRejection>,
) -> Result<Json<Value>, Failure> {
    let Extension(profile) = profile.ok_or_else(|| errors::pending(id))?;
    let invalid = || {
        errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Filter tidak valid.",
        )
    };
    let Query(filter) = query.map_err(|_| invalid())?;
    let role = filter.role.as_deref();
    match (catalog, role) {
        (_, None) | (Catalog::Partners, Some("customer" | "supplier")) => {}
        _ => return Err(invalid()),
    }
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let unavailable = |e| errors::database(id, e);
    let mut conn = pool.acquire().await.map_err(unavailable)?;
    let items = repository::list(&mut conn, &profile, catalog, role)
        .await
        .map_err(unavailable)?;
    Ok(success(id, json!({"items":items})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Search {
    q: String,
}
async fn search(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
    query: Result<Query<Search>, QueryRejection>,
) -> Result<Json<Value>, Failure> {
    let invalid = || {
        errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Isi kata pencarian.",
        )
    };
    let Query(search) = query.map_err(|_| invalid())?;
    let q = search.q.trim();
    if q.is_empty() || !input::safe(&search.q) {
        return Err(invalid());
    }
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let items = sqlx::query_scalar::<_, Value>(
        "SELECT to_jsonb(hit) FROM (
 SELECT id,'partner' AS kind,name AS label FROM partners WHERE profile_id=$1
 UNION ALL SELECT id,'ingredient',name FROM ingredients WHERE profile_id=$1
 UNION ALL SELECT id,'invoice',invoice_number FROM invoices WHERE profile_id=$1
 ) hit WHERE strpos(lower(label),lower($2))>0 ORDER BY label,kind,id",
    )
    .bind(scope.profile_id())
    .bind(q)
    .fetch_all(pool)
    .await
    .map_err(|e| errors::database(id, e))?;
    Ok(success(id, json!({"items":items})))
}
