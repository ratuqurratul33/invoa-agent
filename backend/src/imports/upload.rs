use super::*;
use axum::extract::Multipart;
use core_import::{CsvDataset, ExpenseImportMode, MAX_CSV_BYTES, MAX_RECEIPT_BYTES};
use sha2::{Digest, Sha256};

pub(super) struct File {
    pub name: String,
    pub data: Vec<u8>,
    pub mime: String,
    pub account: Option<String>,
    pub dataset: Option<CsvDataset>,
    pub mode: ExpenseImportMode,
}
impl File {
    pub fn fingerprint(&self) -> Value {
        json!({"sha256":format!("{:x}",Sha256::digest(&self.data)),"filename":self.name,"account":self.account,"dataset":self.dataset,"mode":self.mode,"mime":self.mime})
    }
    pub fn validate(&self) -> Result<()> {
        if self.dataset.is_some() {
            let text = std::str::from_utf8(&self.data).map_err(|_| invalid())?;
            if !self.name.to_ascii_lowercase().ends_with(".csv")
                || text.contains('\0')
                || !matches!(
                    self.mime.as_str(),
                    "text/csv"
                        | "text/plain"
                        | "application/vnd.ms-excel"
                        | "application/octet-stream"
                        | ""
                )
            {
                return Err(invalid());
            }
        } else {
            use image::{ImageFormat, ImageReader, Limits};
            let format = match self.mime.as_str() {
                "image/png" => ImageFormat::Png,
                "image/jpeg" => ImageFormat::Jpeg,
                "image/webp" => ImageFormat::WebP,
                _ => return Err(invalid()),
            };
            if image::guess_format(&self.data).ok() != Some(format) {
                return Err(invalid());
            }
            let mut limits = Limits::default();
            limits.max_image_width = Some(8192);
            limits.max_image_height = Some(8192);
            limits.max_alloc = Some(96 * 1024 * 1024);
            let reader = || ImageReader::with_format(std::io::Cursor::new(&self.data), format);
            let (w, h) = reader().into_dimensions().map_err(|_| invalid())?;
            if u64::from(w) * u64::from(h) > 16_000_000 {
                return Err(invalid());
            }
            let mut r = reader();
            r.limits(limits);
            r.decode().map_err(|_| invalid())?;
        }
        Ok(())
    }
}
pub(super) async fn read(req: Request, id: Uuid, ocr: bool) -> std::result::Result<File, Failure> {
    let bad = || fail(id, invalid());
    let large = || {
        errors::failure(
            id,
            StatusCode::PAYLOAD_TOO_LARGE,
            "VALIDATION_ERROR",
            "Ukuran unggahan melebihi batas.",
        )
    };
    let multipart_err = |e: axum::extract::multipart::MultipartError| {
        if e.status() == StatusCode::PAYLOAD_TOO_LARGE {
            large()
        } else {
            bad()
        }
    };
    let mut parts = Multipart::from_request(req, &()).await.map_err(|_| bad())?;
    let mut fields = std::collections::HashMap::new();
    let mut file = None;
    while let Some(mut part) = parts.next_field().await.map_err(multipart_err)? {
        let key = part.name().ok_or_else(bad)?.to_string();
        if key == "file" && file.is_none() {
            let name = part
                .file_name()
                .filter(|n| {
                    !n.is_empty()
                        && n.len() <= 255
                        && !n.contains(['/', '\\'])
                        && !core_import::has_unsafe_chars(n)
                })
                .ok_or_else(bad)?
                .to_string();
            let mime = part
                .content_type()
                .unwrap_or_default()
                .split(';')
                .next()
                .unwrap_or_default()
                .to_ascii_lowercase();
            let max = if ocr {
                MAX_RECEIPT_BYTES
            } else {
                MAX_CSV_BYTES
            };
            let mut data = Vec::new();
            while let Some(chunk) = part.chunk().await.map_err(multipart_err)? {
                if data.len() + chunk.len() > max {
                    return Err(large());
                }
                data.extend_from_slice(&chunk);
            }
            if data.is_empty() {
                return Err(bad());
            }
            file = Some((name, mime, data));
        } else if key == "cash_account_id"
            || (!ocr && matches!(key.as_str(), "dataset" | "expense_mode"))
        {
            let value = part.text().await.map_err(multipart_err)?;
            if value.len() > 256
                || value.trim().is_empty()
                || core_import::has_unsafe_chars(&value)
                || fields.insert(key, value).is_some()
            {
                return Err(bad());
            }
        } else {
            return Err(bad());
        }
    }
    let (name, mime, data) = file.ok_or_else(bad)?;
    let dataset = if ocr {
        None
    } else {
        Some(serde_json::from_value(json!(fields.get("dataset"))).map_err(|_| bad())?)
    };
    let mode = match fields.get("expense_mode").map(String::as_str) {
        None | Some("historical") => ExpenseImportMode::Historical,
        Some("current_transaction") if dataset == Some(CsvDataset::Expense) => {
            ExpenseImportMode::CurrentTransaction
        }
        _ => return Err(bad()),
    };
    Ok(File {
        name,
        mime,
        data,
        account: fields.remove("cash_account_id"),
        dataset,
        mode,
    })
}
