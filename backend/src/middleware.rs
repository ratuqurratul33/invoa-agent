use crate::{errors, state::AppState};
use axum::{
    extract::{Request, State},
    http::StatusCode,
    middleware::Next,
    response::Response,
    Extension,
};
use invoa_agent_security::auth;
use uuid::Uuid;

pub async fn authenticate(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    req: Request,
    next: Next,
) -> Result<Response, errors::Failure> {
    let verifier = state.verifier.ok_or_else(|| errors::pending(id))?;
    auth::authorize(State(verifier), req, next)
        .await
        .map_err(|e| errors::security(id, e))
}

pub async fn resolve_profile(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(session): Extension<auth::Session>,
    mut req: Request,
    next: Next,
) -> Result<Response, errors::Failure> {
    use invoa_agent_security::store::{resolve_scope, StoreError};
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let scope = resolve_scope(pool, &session)
        .await
        .map_err(|error| match error {
            StoreError::Rejected(e) => errors::security(id, e),
            StoreError::Database(e) => errors::database(id, e),
        })?;
    req.extensions_mut().insert(scope);
    Ok(next.run(req).await)
}

pub async fn require_key(
    Extension(id): Extension<Uuid>,
    mut req: Request,
    next: Next,
) -> Result<Response, errors::Failure> {
    let mut keys = req.headers().get_all("idempotency-key").iter();
    let key = keys
        .next()
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.contains(char::is_control))
        .map(str::trim);
    let Some(key) = key.filter(|k| !k.is_empty() && k.len() <= 256 && keys.next().is_none()) else {
        return Err(errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Idempotency-Key wajib dan harus tunggal.",
        ));
    };
    let key = key.to_owned();
    req.extensions_mut().insert(key);
    Ok(next.run(req).await)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{body::Body, middleware::from_fn, routing::patch, Router};
    use tower::ServiceExt;

    #[tokio::test]
    async fn patch_requires_one_nonempty_key() {
        let app = Router::new()
            .route("/", patch(|| async { StatusCode::NO_CONTENT }))
            .layer(from_fn(require_key))
            .layer(Extension(Uuid::new_v4()));
        for (keys, expected) in [
            (vec![], 400),
            (vec![" "], 400),
            (vec!["ab\tcd"], 400),
            (vec!["a", "b"], 400),
            (vec!["a"], 204),
        ] {
            let mut request = Request::builder().method("PATCH").uri("/");
            for key in keys {
                request = request.header("idempotency-key", key);
            }
            let response = app
                .clone()
                .oneshot(request.body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(response.status().as_u16(), expected);
        }
    }
}
