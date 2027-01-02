mod input;
pub(crate) mod pdf;
mod read;
mod service;
use crate::transaction::{Error, Outcome};
use axum::http::StatusCode;
pub(crate) use input::{parse, Command};
pub(crate) use read::reads;
use serde::Deserialize;
use serde_json::{json, Value};
pub(crate) use service::execute;
use uuid::Uuid;
fn invalid() -> Error {
    Error::Rejected(
        StatusCode::BAD_REQUEST,
        "VALIDATION_ERROR",
        "Periksa pelanggan, tanggal, item, diskon dan pembayaran.",
    )
}
fn stale() -> Error {
    Error::Rejected(
        StatusCode::CONFLICT,
        "STALE_DATA",
        "Harga, campaign atau status berubah. Periksa kembali invoice.",
    )
}
