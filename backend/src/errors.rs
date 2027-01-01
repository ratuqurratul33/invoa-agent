use axum::{http::StatusCode, Extension, Json};
use invoa_agent_security::error::{ApiError, ErrorCode};
use serde_json::{json, Value};

pub type Failure = (StatusCode, Json<Value>);

pub fn failure(id: uuid::Uuid, status: StatusCode, code: &str, message: &str) -> Failure {
    (
        status,
        Json(json!({
            "success": false, "data": null, "message": message,
            "errors": [{"code": code}], "request_id": id.to_string()
        })),
    )
}

pub fn security(id: uuid::Uuid, error: ApiError) -> Failure {
    // Kia: expose a typed expiration reason before mapping AUTH_EXPIRED.
    match error.code {
        ErrorCode::Unauthenticated => failure(
            id,
            StatusCode::UNAUTHORIZED,
            "AUTH_INVALID",
            "Sesi tidak valid. Silakan masuk kembali.",
        ),
        ErrorCode::ForbiddenProfile => failure(
            id,
            StatusCode::FORBIDDEN,
            "FORBIDDEN",
            "Akses profil ditolak.",
        ),
        _ => failure(
            id,
            StatusCode::INTERNAL_SERVER_ERROR,
            "INTERNAL_ERROR",
            "Permintaan gagal diproses.",
        ),
    }
}

pub fn pending(id: uuid::Uuid) -> Failure {
    failure(
        id,
        StatusCode::SERVICE_UNAVAILABLE,
        "DATA_UNAVAILABLE",
        "Layanan profil belum tersedia.",
    )
}

pub async fn not_found(Extension(id): Extension<uuid::Uuid>) -> (StatusCode, Json<Value>) {
    failure(
        id,
        StatusCode::NOT_FOUND,
        "NOT_FOUND",
        "Rute tidak ditemukan",
    )
}

pub async fn method_not_allowed(Extension(id): Extension<uuid::Uuid>) -> Failure {
    failure(
        id,
        StatusCode::METHOD_NOT_ALLOWED,
        "METHOD_NOT_ALLOWED",
        "Metode tidak didukung",
    )
}

#[test]
fn security_mapping_ignores_message() {
    let id = uuid::Uuid::new_v4();
    let invalid = security(
        id,
        ApiError::new(ErrorCode::Unauthenticated, "AUTH_EXPIRED"),
    );
    assert_eq!(invalid.0, 401);
    assert_eq!(invalid.1 .0["errors"][0]["code"], "AUTH_INVALID");
    let denied = security(id, ApiError::forbidden_profile());
    assert_eq!(denied.0, 403);
    assert_eq!(denied.1 .0["errors"][0]["code"], "FORBIDDEN");
}
