use axum::{
    extract::Request,
    http::{header, HeaderName, HeaderValue, Method},
    middleware::{self, Next},
    response::Response,
    routing::get,
    Router,
};
use tower_http::cors::CorsLayer;

use crate::state::AppState;

pub fn router(origins: Vec<HeaderValue>, state: AppState) -> Router {
    limited_router(origins, state, crate::middleware::Limits::configured())
}

pub(crate) fn limited_router(
    origins: Vec<HeaderValue>,
    state: AppState,
    limits: crate::middleware::Limits,
) -> Router {
    let protected = Router::new()
        .merge(crate::master_data::router())
        .merge(crate::reports::router())
        .merge(crate::imports::router())
        .merge(crate::agent::router())
        .route("/api/v1/session", get(crate::master_data::session))
        .route("/api/v1/profile", get(crate::master_data::profile))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            crate::middleware::resolve_profile,
        ))
        .route_layer(middleware::from_fn_with_state(
            limits,
            crate::middleware::limit,
        ))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            crate::middleware::authenticate,
        ));
    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST, Method::PATCH])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            HeaderName::from_static("idempotency-key"),
        ])
        .expose_headers([
            HeaderName::from_static("x-request-id"),
            header::CONTENT_DISPOSITION,
        ]);
    Router::new()
        .route("/health", get(crate::handlers::health))
        .merge(protected)
        .method_not_allowed_fallback(crate::errors::method_not_allowed)
        .fallback(crate::errors::not_found)
        .layer(axum::extract::DefaultBodyLimit::max(256 * 1024))
        .with_state(state)
        .layer(cors)
        .layer(middleware::from_fn(trace_request))
}

async fn trace_request(mut req: Request, next: Next) -> Response {
    let id = uuid::Uuid::new_v4();
    req.extensions_mut().insert(id);
    let method = req.method().clone();
    let mut response = next.run(req).await;
    response
        .headers_mut()
        .insert("x-request-id", id.to_string().parse().unwrap());
    tracing::info!(%id, %method, status = response.status().as_u16(), "request");
    response
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use tower::ServiceExt;

    #[tokio::test]
    async fn allow_profile_preflight_without_credentials() {
        let origin = "http://localhost:5173";
        let app = router(
            vec![origin.parse().unwrap()],
            AppState {
                imports: None,
                pool: None,
                verifier: None,
            },
        );
        let request = Request::builder()
            .uri("/api/v1/profile")
            .method(Method::OPTIONS)
            .header(header::ORIGIN, origin)
            .header(header::ACCESS_CONTROL_REQUEST_METHOD, "PATCH")
            .header(
                header::ACCESS_CONTROL_REQUEST_HEADERS,
                "authorization,idempotency-key",
            )
            .body(Body::empty())
            .unwrap();
        let res = app.oneshot(request).await.unwrap();
        assert!(res.status().is_success());
        assert_eq!(res.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN], origin);
        assert!(res.headers()[header::ACCESS_CONTROL_ALLOW_HEADERS]
            .to_str()
            .unwrap()
            .contains("idempotency-key"));
    }

    #[tokio::test]
    async fn health_and_error_without_database() {
        let app = router(
            vec!["http://localhost:5173".parse().unwrap()],
            AppState {
                imports: None,
                pool: None,
                verifier: None,
            },
        );
        for (path, status) in [
            ("/health", 200),
            ("/missing", 404),
            ("/api/v1/session", 503),
            ("/api/v1/profile", 503),
            ("/api/v1/partners", 503),
            ("/api/v1/ingredients", 503),
            ("/api/v1/menus", 503),
            ("/api/v1/cash-accounts", 503),
        ] {
            let req = Request::builder()
                .uri(path)
                .header("origin", "https://unknown.example")
                .body(Body::empty())
                .unwrap();
            let res = app.clone().oneshot(req).await.unwrap();
            assert_eq!(res.status().as_u16(), status);
            assert!(!res
                .headers()
                .contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN));
            let id = res.headers()["x-request-id"].to_str().unwrap().to_owned();
            let bytes = to_bytes(res.into_body(), 4096).await.unwrap();
            let data: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
            if status != 200 {
                assert_eq!(data["request_id"], id);
            } else {
                assert_eq!(data["status"], "ok");
            }
        }
    }
}
