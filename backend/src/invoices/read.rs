use super::*;
use crate::{
    errors::{self, Failure},
    master_data::{input::safe, success},
    state::AppState,
};
use axum::{
    extract::{rejection::QueryRejection, MatchedPath, Path, Query, State},
    http::header,
    response::{IntoResponse, Response},
    routing::get,
    Extension, Router,
};
use invoa_agent_security::auth::ProfileScope;

pub(crate) fn reads() -> Router<AppState> {
    Router::new()
        .route("/api/v1/invoices", get(read))
        .route("/api/v1/invoices/{id}", get(read))
        .route("/api/v1/invoices/{id}/pdf", get(read))
        .route("/api/v1/receipts/{id}/pdf", get(read))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Filter {
    page: Option<i32>,
    limit: Option<i32>,
    status: Option<String>,
    q: Option<String>,
}
async fn read(
    State(state): State<AppState>,
    Extension(request): Extension<Uuid>,
    Extension(scope): Extension<ProfileScope>,
    path: MatchedPath,
    id: Option<Path<String>>,
    query: Result<Query<Filter>, QueryRejection>,
) -> Result<Response, Failure> {
    let bad = || {
        errors::failure(
            request,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Periksa ID dan filter invoice.",
        )
    };
    let Query(f) = query.map_err(|_| bad())?;
    let path = path.as_str();
    let receipt = path.starts_with("/api/v1/receipts/");
    let single = path.contains("{id}");
    let id = id.map(|p| p.0);
    let page = f.page.unwrap_or(1);
    let limit = f.limit.unwrap_or(10);
    if page < 1
        || !(1..=100).contains(&limit)
        || single != id.is_some()
        || id.as_ref().is_some_and(|v| !safe(v))
        || f.q.as_ref().is_some_and(|v| !safe(v))
        || f.status
            .as_deref()
            .is_some_and(|v| !matches!(v, "draft" | "unpaid" | "paid" | "cancelled"))
    {
        return Err(bad());
    }
    let pool = state
        .pool
        .as_ref()
        .ok_or_else(|| errors::pending(request))?;
    let mut data: Value = sqlx::query_scalar(include_str!("read.sql"))
        .bind(scope.profile_id())
        .bind(f.status)
        .bind(f.q)
        .bind(id.as_deref().filter(|_| !receipt))
        .bind(id.as_deref().filter(|_| receipt))
        .bind(i64::from(limit))
        .bind(i64::from(page - 1) * i64::from(limit))
        .fetch_one(pool)
        .await
        .map_err(|e| errors::database(request, e))?;
    if single {
        let item = data["items"]
            .as_array_mut()
            .and_then(Vec::pop)
            .unwrap_or(Value::Null);
        if item.is_null() {
            return Err(errors::failure(
                request,
                StatusCode::NOT_FOUND,
                "NOT_FOUND",
                "Dokumen tidak ditemukan.",
            ));
        }
        if path.ends_with("/pdf") {
            let (name, bytes) = tokio::task::spawn_blocking(move || pdf::render(&item, receipt))
                .await
                .map_err(|_| errors::pending(request))?;
            return Ok((
                [
                    (header::CONTENT_TYPE, "application/pdf".to_string()),
                    (header::CACHE_CONTROL, "private, no-store".to_string()),
                    (
                        header::CONTENT_DISPOSITION,
                        format!("attachment; filename=\"{name}\""),
                    ),
                ],
                bytes,
            )
                .into_response());
        }
        return Ok(success(request, item).into_response());
    }
    data["page"] = json!(page);
    data["limit"] = json!(limit);
    data["total_pages"] = json!(data["total_items"]
        .as_u64()
        .unwrap_or(0)
        .div_ceil(limit as u64));
    Ok(success(request, data).into_response())
}
