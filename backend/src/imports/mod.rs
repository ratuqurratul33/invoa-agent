mod store;
mod upload;
use crate::{
    errors::{self, Failure},
    master_data::success,
    state::AppState,
};
use axum::{
    extract::{DefaultBodyLimit, FromRequest, MatchedPath, Path, Request, State},
    http::{Method, StatusCode},
    routing::post,
    Extension, Json, Router,
};
use core_import::{ColumnMappingSuggester, ErrorCode as Code, OcrCsvError, ReceiptExtractor};
use invoa_agent_security::auth::{ProfileScope, Session};
use invoa_ocr_csv as core_import;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use tokio::sync::Semaphore;
use uuid::Uuid;

#[derive(Clone)]
pub struct Adapters {
    url: Arc<str>,
    slots: Arc<Semaphore>,
    extractor: Option<Arc<dyn ReceiptExtractor + Send + Sync>>,
    mapper: Option<Arc<dyn ColumnMappingSuggester + Send + Sync>>,
}
impl Adapters {
    pub fn new(url: String) -> Self {
        Self {
            url: url.into(),
            slots: Arc::new(Semaphore::new(3)),
            extractor: None,
            mapper: None,
        }
    }
}

const CSV: &str = "/api/v1/imports/csv/preview";
const OCR: &str = "/api/v1/ocr/receipts";
pub fn router() -> Router<AppState> {
    Router::new()
        .route(
            CSV,
            post(handle)
                .layer::<_, std::convert::Infallible>(DefaultBodyLimit::max(
                    core_import::MAX_CSV_BYTES + 16384,
                ))
                .patch(handle),
        )
        .route(
            OCR,
            post(handle)
                .layer::<_, std::convert::Infallible>(DefaultBodyLimit::max(
                    core_import::MAX_RECEIPT_BYTES + 16384,
                ))
                .patch(handle),
        )
        .route("/api/v1/imports/csv/confirm", post(handle))
        .route("/api/v1/imports/csv/cancel", post(handle))
        .route("/api/v1/ocr/receipts/{id}/confirm", post(handle))
        .route("/api/v1/ocr/receipts/{id}/cancel", post(handle))
        .route_layer(axum::middleware::from_fn(crate::middleware::require_key))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edit {
    id: Option<String>,
    batch_id: Option<String>,
    expected_version: u32,
    patch: Option<Value>,
}
struct Job {
    profile: String,
    owner: String,
    sub: String,
    key: String,
    op: String,
    ocr: bool,
    action: Action,
}
enum Action {
    Upload(upload::File),
    Edit {
        target: String,
        version: u32,
        patch: Option<Value>,
        cancel: bool,
    },
}
type Result<T> = std::result::Result<T, OcrCsvError>;
fn err(code: Code) -> OcrCsvError {
    OcrCsvError::new(code, "Permintaan impor gagal.")
}
fn invalid() -> OcrCsvError {
    err(Code::InvalidInput)
}
fn duplicate_receipt() -> OcrCsvError {
    err(Code::DuplicateRequest).with_hint("DUPLICATE_RECEIPT")
}
fn fail(id: Uuid, e: OcrCsvError) -> Failure {
    if e.code == Code::DuplicateRequest && e.hint.as_deref() == Some("DUPLICATE_RECEIPT") {
        return errors::failure(
            id,
            StatusCode::CONFLICT,
            "DUPLICATE_RECEIPT",
            "Nomor bon sudah digunakan untuk supplier ini.",
        );
    }
    let (status, code, msg) = match e.code {
        Code::NotFound => (404, "NOT_FOUND", "Draft atau referensi tidak ditemukan."),
        Code::ForbiddenProfile => (403, "FORBIDDEN", "Akses profil ditolak."),
        Code::ConflictVersion => (
            409,
            "STALE_DATA",
            "Preview berubah atau kedaluwarsa. Buat preview baru.",
        ),
        Code::DuplicateRequest => (
            409,
            "DUPLICATE_REQUEST",
            "File, bon atau kunci sudah digunakan.",
        ),
        Code::InsufficientBalance => (409, "INSUFFICIENT_CASH", "Saldo tidak cukup."),
        Code::OcrUnavailable => (
            503,
            "OCR_UNAVAILABLE",
            "OCR belum tersedia. Gunakan input manual.",
        ),
        Code::StorageUnavailable => (503, "DATA_UNAVAILABLE", "Layanan impor belum tersedia."),
        Code::NeedsCorrection => (400, "NEEDS_CORRECTION", "Periksa data atau akun kas."),
        Code::UnitMismatch => (400, "UNIT_MISMATCH", "Satuan tidak sesuai."),
        Code::InvalidInput => (
            400,
            "VALIDATION_ERROR",
            "Periksa file, kolom, versi, dan data impor.",
        ),
    };
    errors::failure(id, StatusCode::from_u16(status).unwrap(), code, msg)
}
async fn handle(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ProfileScope>,
    Extension(session): Extension<Session>,
    Extension(key): Extension<String>,
    (route, path): (MatchedPath, Option<Path<String>>),
    req: Request,
) -> std::result::Result<Json<Value>, Failure> {
    let bad = || fail(id, invalid());
    if key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(bad());
    }
    let adapters = state.imports.ok_or_else(|| errors::pending(id))?;
    let permit = adapters
        .slots
        .clone()
        .try_acquire_owned()
        .map_err(|_| fail(id, err(Code::StorageUnavailable)))?;
    let uri = route.as_str();
    let ocr = uri.starts_with(OCR);
    let method = req.method().clone();
    let op = format!("{method} {uri}");
    let action = if method == Method::POST && matches!(uri, CSV | OCR) {
        Action::Upload(upload::read(req, id, ocr).await?)
    } else {
        let Json(edit) = Json::<Edit>::from_request(req, &())
            .await
            .map_err(|_| bad())?;
        let revise = method == Method::PATCH;
        if edit.expected_version == 0
            || revise != edit.patch.is_some()
            || edit
                .patch
                .as_ref()
                .is_some_and(|p| p.as_object().is_none_or(|o| o.is_empty()))
        {
            return Err(bad());
        }
        let target = match (ocr, revise, edit.id, edit.batch_id, path) {
            (true, true, Some(t), None, None)
            | (true, false, None, None, Some(Path(t)))
            | (false, _, None, Some(t), None) => t,
            _ => return Err(bad()),
        };
        Uuid::parse_str(&target).map_err(|_| bad())?;
        Action::Edit {
            target,
            version: edit.expected_version,
            patch: edit.patch,
            cancel: uri.ends_with("/cancel"),
        }
    };
    let job = Job {
        profile: scope.profile_id().into(),
        owner: scope.user_id().into(),
        sub: session.sub,
        key,
        op,
        ocr,
        action,
    };
    let out = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        store::run(job, adapters)
    })
    .await
    .map_err(|_| errors::pending(id))?
    .map_err(|e| fail(id, e))?;
    Ok(success(id, out))
}

#[cfg(test)]
pub(crate) fn test_adapters(name: &str) -> Adapters {
    let url = std::env::var("TEST_DB").unwrap_or_else(|_| {
        format!(
            "postgres://invoa_test@127.0.0.1:{}/postgres",
            std::env::var("INVOA_TEST_PG_PORT").unwrap()
        )
    });
    let mut url = url::Url::parse(&url).unwrap();
    url.set_path(name);
    let mut adapters = Adapters::new(url.to_string());
    struct Fixture;
    impl ReceiptExtractor for Fixture {
        fn extract(&self, _: &[u8]) -> Result<core_import::ReceiptExtraction> {
            core_import::SyntheticSvgReceiptExtractor.extract(include_bytes!(
                "../../../modules/ocr-csv/tests/fixtures/bon-gula-10kg.svg"
            ))
        }
    }
    adapters.extractor = Some(Arc::new(Fixture));
    adapters
}
pub(crate) use store::expire;
#[test]
fn no_provider_does_not_fake_receipts() {
    let mut png = std::io::Cursor::new(Vec::new());
    image::DynamicImage::new_rgb8(2, 2)
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    let unavailable = crate::imports::Adapters::new(String::new());
    let job = crate::imports::Job {
        profile: "a".into(),
        owner: "u".into(),
        sub: "user_a".into(),
        key: "test".into(),
        op: "ocr".into(),
        ocr: true,
        action: crate::imports::Action::Upload(crate::imports::upload::File {
            name: "test.png".into(),
            data: png.get_ref().clone(),
            mime: "image/png".into(),
            account: None,
            dataset: None,
            mode: invoa_ocr_csv::ExpenseImportMode::Historical,
        }),
    };
    assert_eq!(
        crate::imports::store::run(job, unavailable)
            .unwrap_err()
            .code,
        invoa_ocr_csv::ErrorCode::OcrUnavailable
    );
}
