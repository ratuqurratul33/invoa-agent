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

// The model call has its own quota after idempotency replay in agent/lifecycle.rs.
#[derive(Clone)]
pub(crate) struct Limits([invoa_agent_security::guard::RateLimiter; 5]);
impl Limits {
    pub(crate) fn new(values: [usize; 5]) -> Self {
        Self(values.map(|v| {
            invoa_agent_security::guard::RateLimiter::new(v, std::time::Duration::from_secs(60))
        }))
    }
    pub(crate) fn configured() -> Self {
        Self::new(
            [
                ("API", 120),
                ("MUTATION", 60),
                ("OCR", 10),
                ("CSV", 10),
                ("EXPORT", 10),
            ]
            .map(|(name, default)| {
                std::env::var(format!("{name}_REQUESTS_PER_MINUTE"))
                    .ok()
                    .and_then(|v| v.parse().ok())
                    .filter(|v| *v > 0)
                    .unwrap_or(default)
            }),
        )
    }
    fn allow(&self, sub: &str, path: &str, read: bool) -> bool {
        let group = match path {
            "/api/v1/ocr/receipts" => 2,
            "/api/v1/imports/csv/preview" => 3,
            "/api/v1/reports/cash-flow/export" => 4,
            _ if read => 0,
            _ => 1,
        };
        self.0[group].check(sub).is_ok()
    }
}
pub(crate) async fn limit(
    State(limits): State<Limits>,
    Extension(id): Extension<Uuid>,
    Extension(session): Extension<auth::Session>,
    path: axum::extract::MatchedPath,
    req: Request,
    next: Next,
) -> Result<Response, errors::Failure> {
    if !limits.allow(
        &session.sub,
        path.as_str(),
        matches!(
            *req.method(),
            axum::http::Method::GET | axum::http::Method::HEAD
        ),
    ) {
        return Err(errors::failure(
            id,
            StatusCode::TOO_MANY_REQUESTS,
            "RATE_LIMITED",
            "Terlalu banyak permintaan. Coba kembali dalam satu menit.",
        ));
    }
    Ok(next.run(req).await)
}
#[test]
fn independent_quotas_by_subject_and_operation() {
    let limits = Limits::new([1; 5]);
    for (path, read) in [
        ("/api/v1/profile", true),
        ("/api/v1/profile", false),
        ("/api/v1/ocr/receipts", false),
        ("/api/v1/imports/csv/preview", false),
        ("/api/v1/reports/cash-flow/export", true),
    ] {
        assert!(limits.allow("a", path, read));
        assert!(!limits.allow("a", path, read));
        assert!(limits.allow("b", path, read));
    }
}
