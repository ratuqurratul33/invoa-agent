use axum::{http::StatusCode, Extension, Json};
use serde_json::{json, Value};

pub async fn not_found(Extension(id): Extension<uuid::Uuid>) -> (StatusCode, Json<Value>) {
    (StatusCode::NOT_FOUND, Json(json!({
        "success": false, "data": null, "message": "Rute tidak ditemukan",
        "errors": [{"code": "NOT_FOUND"}], "request_id": id.to_string()
    })))
}

