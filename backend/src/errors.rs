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
    // The security module owns status and contract code, and its messages are safe to show.
    let message = match error.code {
        ErrorCode::InternalError => "Permintaan gagal diproses.",
        _ => &error.message,
    };
    failure(id, error.code.status(), error.code.v1_code(), message)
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
    for (code, status, expected) in [
        (ErrorCode::AuthExpired, 401, "AUTH_EXPIRED"),
        (ErrorCode::PlanExpired, 409, "PLAN_EXPIRED"),
        (ErrorCode::ConflictVersion, 409, "STALE_DATA"),
        (ErrorCode::InsufficientBalance, 422, "INSUFFICIENT_CASH"),
    ] {
        let mapped = security(id, ApiError::new(code, "pesan"));
        assert_eq!(mapped.0, status);
        assert_eq!(mapped.1 .0["errors"][0]["code"], expected);
    }
    let internal = security(
        id,
        ApiError::new(ErrorCode::InternalError, "SELECT rahasia"),
    );
    assert_eq!(internal.1 .0["message"], "Permintaan gagal diproses.");
}
