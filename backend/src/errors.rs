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

pub fn database(id: uuid::Uuid, e: sqlx::Error) -> Failure {
    let code = e.as_database_error().and_then(|e| e.code());
    tracing::warn!(request_id=%id,sqlstate=code.as_deref().unwrap_or("unknown"),"Database operation failed");
    match code.as_deref() {
        Some("P0409") => failure(
            id,
            StatusCode::CONFLICT,
            "DUPLICATE_REQUEST",
            "Kunci sudah dipakai untuk permintaan berbeda.",
        ),
        Some("23505")
            if e.as_database_error().and_then(|e| e.constraint())
                == Some("uq_purchases_profile_supplier_receipt_norm") =>
        {
            failure(
                id,
                StatusCode::CONFLICT,
                "DUPLICATE_RECEIPT",
                "Nomor bon sudah digunakan untuk supplier ini.",
            )
        }
        Some("23505") => failure(
            id,
            StatusCode::CONFLICT,
            "VALIDATION_ERROR",
            "Nama atau identitas data sudah digunakan.",
        ),
        Some("23503") => failure(id, StatusCode::CONFLICT, "IN_USE", "Data masih digunakan."),
        Some("23514" | "22003" | "22P05" | "22P02" | "22007" | "22008") => failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Nilai di luar batas atau format tidak valid.",
        ),
        _ => match e {
            sqlx::Error::RowNotFound => failure(
                id,
                StatusCode::NOT_FOUND,
                "NOT_FOUND",
                "Data tidak ditemukan.",
            ),
            _ => failure(
                id,
                StatusCode::SERVICE_UNAVAILABLE,
                "DATA_UNAVAILABLE",
                "Data belum tersedia.",
            ),
        },
    }
}
