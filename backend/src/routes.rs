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
    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST, Method::PATCH])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            HeaderName::from_static("idempotency-key"),
        ])
        .expose_headers([HeaderName::from_static("x-request-id")]);
    Router::new()
        .route("/health", get(crate::handlers::health))
        .fallback(crate::errors::not_found)
        .with_state(state)
        .layer(cors)
        .layer(middleware::from_fn(trace_request))
}

async fn trace_request(mut req: Request, next: Next) -> Response {
    let id = uuid::Uuid::new_v4();
    req.extensions_mut().insert(id);
    let method = req.method().clone();
    let mut response = next.run(req).await;
    response.headers_mut().insert("x-request-id", id.to_string().parse().unwrap());
    tracing::info!(%id, %method, status = response.status().as_u16(), "request");
    response
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use tower::ServiceExt;

    #[tokio::test]
    async fn health_and_error_without_database() {
        let app = router(vec!["http://localhost:5173".parse().unwrap()], AppState { pool: None });
        for (path, status) in [("/health", 200), ("/missing", 404)] {
            let req = Request::builder().uri(path)
                .header("origin", "https://unknown.example")
                .body(Body::empty()).unwrap();
            let res = app.clone().oneshot(req).await.unwrap();
            assert_eq!(res.status().as_u16(), status);
            assert!(!res.headers().contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN));
            let id = res.headers()["x-request-id"].to_str().unwrap().to_owned();
            let bytes = to_bytes(res.into_body(), 4096).await.unwrap();
            let data: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
            if status == 404 {
                assert_eq!(data["request_id"], id);
            } else {
                assert_eq!(data["status"], "ok");
            }
        }
    }
}

