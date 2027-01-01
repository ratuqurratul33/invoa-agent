use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;

/// Stable error codes shared between the Rust backend and React frontend.
/// Never expose SQL errors, stack traces, secret keys, or raw provider payloads.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    Unauthenticated,
    /// Signature is valid but the token is past `exp`; the client may refresh it.
    AuthExpired,
    ForbiddenProfile,
    InvalidInput,
    RateLimited,
    AmbiguousEntity,
    NotFound,
    ConflictVersion,
    /// The reviewed draft is past its server-side lifetime.
    PlanExpired,
    DuplicateRequest,
    InsufficientBalance,
    ModelUnavailable,
    InternalError,
}

impl ErrorCode {
    /// Code published in `docs/requirements/api-requirements.md` (`errors[].code`).
    /// Exhaustive on purpose: a new variant must choose its contract code here.
    pub const fn v1_code(self) -> &'static str {
        match self {
            Self::Unauthenticated => "AUTH_INVALID",
            Self::AuthExpired => "AUTH_EXPIRED",
            Self::ForbiddenProfile => "FORBIDDEN",
            Self::InvalidInput => "VALIDATION_ERROR",
            Self::RateLimited => "RATE_LIMITED",
            Self::AmbiguousEntity => "AMBIGUOUS_DATA",
            Self::NotFound => "NOT_FOUND",
            Self::ConflictVersion => "STALE_DATA",
            Self::PlanExpired => "PLAN_EXPIRED",
            Self::DuplicateRequest => "DUPLICATE_REQUEST",
            Self::InsufficientBalance => "INSUFFICIENT_CASH",
            Self::ModelUnavailable => "AI_UNAVAILABLE",
            Self::InternalError => "INTERNAL_ERROR",
        }
    }

    pub const fn status(self) -> StatusCode {
        match self {
            Self::Unauthenticated | Self::AuthExpired => StatusCode::UNAUTHORIZED,
            Self::ForbiddenProfile => StatusCode::FORBIDDEN,
            Self::InvalidInput => StatusCode::BAD_REQUEST,
            Self::RateLimited => StatusCode::TOO_MANY_REQUESTS,
            Self::AmbiguousEntity => StatusCode::CONFLICT,
            Self::NotFound => StatusCode::NOT_FOUND,
            Self::ConflictVersion | Self::PlanExpired => StatusCode::CONFLICT,
            Self::DuplicateRequest => StatusCode::CONFLICT,
            Self::InsufficientBalance => StatusCode::UNPROCESSABLE_ENTITY,
            Self::ModelUnavailable => StatusCode::BAD_GATEWAY,
            Self::InternalError => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ApiError {
    pub code: ErrorCode,
    pub message: String,
    pub recoverable: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
}

impl ApiError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        let recoverable = !matches!(code, ErrorCode::InternalError);
        Self {
            code,
            message: message.into(),
            recoverable,
            hint: None,
        }
    }

    pub fn with_hint(mut self, hint: impl Into<String>) -> Self {
        self.hint = Some(hint.into());
        self
    }

    pub fn unauthenticated() -> Self {
        Self::new(
            ErrorCode::Unauthenticated,
            "Sesi tidak valid. Silakan masuk kembali.",
        )
    }

    pub fn auth_expired() -> Self {
        Self::new(
            ErrorCode::AuthExpired,
            "Sesi telah berakhir. Silakan masuk kembali.",
        )
    }

    pub fn forbidden_profile() -> Self {
        Self::new(
            ErrorCode::ForbiddenProfile,
            "Akses ditolak: data bukan milik profil aktif.",
        )
    }

    pub fn model_unavailable() -> Self {
        Self::new(
            ErrorCode::ModelUnavailable,
            "Layanan AI sedang tidak tersedia. Formulir manual tetap dapat digunakan.",
        )
        .with_hint("Coba lagi beberapa saat atau lanjutkan lewat form manual di menu terkait.")
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.code.status(), Json(self)).into_response()
    }
}
