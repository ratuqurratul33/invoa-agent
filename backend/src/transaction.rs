use axum::http::StatusCode;
use serde_json::Value;
#[derive(Debug)]
pub(crate) enum Error {
    Sql(sqlx::Error),
    Rejected(StatusCode, &'static str, &'static str),
}
impl From<sqlx::Error> for Error {
    fn from(e: sqlx::Error) -> Self {
        Self::Sql(e)
    }
}
pub(crate) struct Outcome {
    pub kind: &'static str,
    pub entity: String,
    pub before: Option<Value>,
    pub data: Value,
}
