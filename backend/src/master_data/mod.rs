mod repository;
#[cfg(test)]
mod tests;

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

// #33: only the server-side Clerk subject lookup may insert this extension.
#[derive(Clone)]
pub(crate) struct ResolvedProfile(pub(crate) String);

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
    let unavailable = |_: sqlx::Error| {
        errors::failure(
            id,
            StatusCode::SERVICE_UNAVAILABLE,
            "DATA_UNAVAILABLE",
            "Data belum tersedia.",
        )
    };
    let mut conn = pool.acquire().await.map_err(unavailable)?;
    let items = repository::list(&mut conn, &profile, catalog, role)
        .await
        .map_err(unavailable)?;
    Ok(Json(
        json!({"success":true,"data":{"items":items},"message":"Data berhasil dimuat.","request_id":id.to_string()}),
    ))
}
