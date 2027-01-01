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

pub async fn require_key(
    Extension(id): Extension<Uuid>,
    req: Request,
    next: Next,
) -> Result<Response, errors::Failure> {
    let mut keys = req.headers().get_all("idempotency-key").iter();
    let key = keys.next().and_then(|v| v.to_str().ok()).map(str::trim);
    if key.is_none_or(str::is_empty) || keys.next().is_some() {
        return Err(errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Idempotency-Key wajib dan harus tunggal.",
        ));
    }
    // Storage and transactional replay require a server-resolved profile.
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
