use crate::error::{ApiError, ErrorCode};
use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

pub const MAX_CHAT_LEN: usize = 500;
pub const MAX_SUMMARY_LEN: usize = 3600;
const MAX_TRACKED_KEYS: usize = 4096;

/// Returns true if input contains unsafe control characters or Unicode BiDi overrides
/// used in visual spoofing attacks (e.g. reversing nominal amounts).
pub fn has_unsafe_chars(s: &str) -> bool {
    s.chars().any(|c| {
        (c.is_control() && c != '\n' && c != '\r' && c != '\t')
            || matches!(
                c,
                '\u{200B}'..='\u{200F}'
                    | '\u{202A}'..='\u{202E}'
                    | '\u{2060}'..='\u{2069}'
                    | '\u{FEFF}'
            )
    })
}

/// Validates user prompt text before forwarding to any tool router or LLM provider.
pub fn validate_prompt(raw: &str) -> Result<&str, ApiError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(ApiError::new(
            ErrorCode::InvalidInput,
            "Pesan tidak boleh kosong.",
        ));
    }
    if trimmed.chars().count() > MAX_CHAT_LEN {
        return Err(ApiError::new(
            ErrorCode::InvalidInput,
            "Pesan terlalu panjang (maksimal 500 karakter).",
        ));
    }
    if has_unsafe_chars(trimmed) {
        return Err(ApiError::new(
            ErrorCode::InvalidInput,
            "Pesan mengandung karakter tidak diizinkan.",
        ));
    }
    Ok(trimmed)
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn has_email(text: &str) -> bool {
    for token in text.split_whitespace() {
        let cleaned = token
            .trim_start_matches(|c: char| {
                !c.is_ascii_alphanumeric() && c != '_' && c != '-' && c != '+'
            })
            .trim_end_matches(|c: char| !c.is_ascii_alphanumeric());
        if let Some((local, domain)) = cleaned.split_once('@')
            && !local.is_empty()
            && !domain.contains('@')
            && let Some((host, tld)) = domain.rsplit_once('.')
            && !host.is_empty()
            && tld.len() >= 2
            && tld.bytes().all(|b| b.is_ascii_alphabetic())
            && !domain.starts_with('.')
        {
            return true;
        }
    }
    false
}

/// Matches Indonesian NPWP format `XX.XXX.XXX.X-XXX.XXX`.
fn has_npwp(text: &str) -> bool {
    let bytes = text.as_bytes();
    if bytes.len() < 20 {
        return false;
    }
    for i in 0..=bytes.len() - 20 {
        if i > 0 && is_word_byte(bytes[i - 1]) {
            continue;
        }
        if i + 20 < bytes.len() && is_word_byte(bytes[i + 20]) {
            continue;
        }
        let s = &bytes[i..i + 20];
        let matched = [0, 1, 3, 4, 5, 7, 8, 9, 11, 13, 14, 15, 17, 18, 19]
            .iter()
            .all(|&idx| s[idx].is_ascii_digit())
            && s[2] == b'.'
            && s[6] == b'.'
            && s[10] == b'.'
            && s[12] == b'-'
            && s[16] == b'.';
        if matched {
            return true;
        }
    }
    false
}

/// Matches standalone 16-digit Indonesian NIK sequences.
fn has_nik(text: &str) -> bool {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_digit() {
            let start = i;
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            let len = i - start;
            let left_ok = start == 0 || !is_word_byte(bytes[start - 1]);
            let right_ok = i == bytes.len() || !is_word_byte(bytes[i]);
            if len == 16 && left_ok && right_ok {
                return true;
            }
        } else {
            i += 1;
        }
    }
    false
}

/// Extracts digit runs allowing single spaces or hyphens (for phone / bank accounts).
fn candidate_digit_spans(text: &str) -> Vec<(usize, usize, String)> {
    let bytes = text.as_bytes();
    let mut spans = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_digit() {
            let start = i;
            let mut end = i;
            let mut digits = String::new();
            while end < bytes.len() {
                let b = bytes[end];
                if b.is_ascii_digit() {
                    digits.push(b as char);
                    end += 1;
                } else if (b == b' ' || b == b'-')
                    && end + 1 < bytes.len()
                    && bytes[end + 1].is_ascii_digit()
                {
                    end += 1;
                } else {
                    break;
                }
            }
            spans.push((start, end, digits));
            i = end;
        } else {
            i += 1;
        }
    }
    spans
}

fn has_phone(text: &str) -> bool {
    let bytes = text.as_bytes();
    for (start, end, digits) in candidate_digit_spans(text) {
        let len = digits.len();
        if !(9..=16).contains(&len) {
            continue;
        }
        let has_plus = start > 0 && bytes[start - 1] == b'+';
        let prefix_ok = (has_plus && digits.starts_with("628"))
            || (!has_plus && (digits.starts_with("08") || digits.starts_with("628")));
        let left_ok = if has_plus {
            start == 1 || !is_word_byte(bytes[start - 2])
        } else {
            start == 0 || !is_word_byte(bytes[start - 1])
        };
        let right_ok = end == bytes.len() || !is_word_byte(bytes[end]);
        if prefix_ok && left_ok && right_ok {
            return true;
        }
    }
    false
}

fn has_keyword(slice: &str, keywords: &[&str]) -> bool {
    let lower = slice.to_ascii_lowercase();
    keywords.iter().any(|kw| {
        lower.match_indices(kw).any(|(pos, _)| {
            let before_ok = pos == 0 || !is_word_byte(lower.as_bytes()[pos - 1]);
            let after_pos = pos + kw.len();
            let after_ok = after_pos == lower.len() || !is_word_byte(lower.as_bytes()[after_pos]);
            before_ok && after_ok
        })
    })
}

fn has_bank_account(text: &str) -> bool {
    const NON_ACCOUNT_CTX: &[&str] = &[
        "resi",
        "jne",
        "j&t",
        "jnt",
        "sicepat",
        "anteraja",
        "pos",
        "tiki",
        "sku",
        "barcode",
        "ean",
        "upc",
        "kode barang",
    ];
    const ACCOUNT_CTX: &[&str] = &[
        "rek",
        "rekening",
        "no rek",
        "no. rek",
        "norek",
        "bca",
        "bri",
        "bni",
        "mandiri",
        "bsi",
        "cimb",
        "permata",
        "danamon",
        "seabank",
        "jago",
        "jenius",
        "tf",
        "transfer",
        "virtual account",
        "va",
    ];
    const BANK_NAMES: &[&str] = &[
        "bca", "bri", "bni", "mandiri", "bsi", "cimb", "permata", "danamon", "seabank", "jago",
        "jenius",
    ];

    for (start, end, digits) in candidate_digit_spans(text) {
        let len = digits.len();
        if !(10..=15).contains(&len) {
            continue;
        }
        let before_start = text[..start]
            .char_indices()
            .rev()
            .nth(31)
            .map_or(0, |(idx, _)| idx);
        let after_end = text[end..]
            .char_indices()
            .nth(24)
            .map_or(text.len(), |(idx, _)| end + idx);
        let before = &text[before_start..start];
        let after = &text[end..after_end];

        if has_keyword(before, NON_ACCOUNT_CTX) {
            continue;
        }
        if has_keyword(before, ACCOUNT_CTX) || has_keyword(after, BANK_NAMES) {
            return true;
        }
    }
    false
}

/// Rejects prompts/summaries containing obvious credentials or contextual PII
/// before sending context to an external AI provider (UU PDP No. 27/2022).
/// Mirrors `web/src/lib/pii.ts` so normal business prompts with numbers + dates
/// (e.g. `"beli gula 10 kg Rp175.000 tanggal 2026-12-26"`) remain allowed.
pub fn ensure_no_sensitive_cloud_data(text: &str) -> Result<(), ApiError> {
    let lower = text.to_lowercase();
    let blocked_words = [
        "password",
        "kata sandi",
        "otp",
        "api_key",
        "secret",
        "bearer ",
    ];
    let has_secret = blocked_words.iter().any(|w| lower.contains(w));
    if has_secret
        || has_email(text)
        || has_npwp(text)
        || has_nik(text)
        || has_phone(text)
        || has_bank_account(text)
    {
        return Err(ApiError::new(
            ErrorCode::InvalidInput,
            "Jangan kirim email, NPWP, NIK, nomor HP, rekening, kata sandi, OTP, atau token ke AI.",
        )
        .with_hint("Hapus informasi sensitif lalu coba lagi, atau gunakan form manual."));
    }
    Ok(())
}

/// Bounded, memory-safe sliding-window rate limiter with automatic stale-key pruning.
#[derive(Clone)]
pub struct RateLimiter {
    max_requests: usize,
    window: Duration,
    inner: Arc<Mutex<HashMap<String, VecDeque<Instant>>>>,
}

impl RateLimiter {
    pub fn new(max_requests: usize, window: Duration) -> Self {
        Self {
            max_requests,
            window,
            inner: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn check(&self, key: &str) -> Result<(), ApiError> {
        self.check_at(key, Instant::now())
    }

    pub fn check_at(&self, key: &str, now: Instant) -> Result<(), ApiError> {
        let mut map = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if map.len() >= MAX_TRACKED_KEYS && !map.contains_key(key) {
            map.retain(|_, q| {
                while let Some(&front) = q.front() {
                    if now.duration_since(front) >= self.window {
                        q.pop_front();
                    } else {
                        break;
                    }
                }
                !q.is_empty()
            });
            if map.len() >= MAX_TRACKED_KEYS {
                return Err(ApiError::new(
                    ErrorCode::RateLimited,
                    "Server sedang sibuk. Coba beberapa detik lagi.",
                ));
            }
        }
        let hits = map.entry(key.to_string()).or_default();
        while let Some(&front) = hits.front() {
            if now.duration_since(front) >= self.window {
                hits.pop_front();
            } else {
                break;
            }
        }
        if hits.len() >= self.max_requests {
            return Err(ApiError::new(
                ErrorCode::RateLimited,
                "Terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar.",
            ));
        }
        hits.push_back(now);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_bidi_and_control_spoofing() {
        assert!(validate_prompt("Rp\u{202E}000.05").is_err());
        assert!(validate_prompt("halo\0dunia").is_err());
        assert_eq!(
            validate_prompt("  beli gula 10 kg  ").unwrap(),
            "beli gula 10 kg"
        );
    }

    #[test]
    fn allows_normal_business_prompts_with_amounts_and_dates() {
        assert!(
            ensure_no_sensitive_cloud_data("beli gula 10 kg Rp175.000 tanggal 2026-12-26").is_ok()
        );
        assert!(
            ensure_no_sensitive_cloud_data(
                "invoice INV-103 10 box Rp200.000 jatuh tempo 2026-12-31"
            )
            .is_ok()
        );
        assert!(ensure_no_sensitive_cloud_data("resi JNE 123456789012").is_ok());
    }

    #[test]
    fn blocks_sensitive_pii_and_credentials() {
        assert!(ensure_no_sensitive_cloud_data("email saya a@b.com").is_err());
        assert!(ensure_no_sensitive_cloud_data("Hubungi a@example.com.").is_err());
        assert!(ensure_no_sensitive_cloud_data("Kirim ke (admin@toko.co.id).").is_err());
        assert!(ensure_no_sensitive_cloud_data("email a@b.com...").is_err());
        assert!(ensure_no_sensitive_cloud_data("hp 081234567890").is_err());
        assert!(ensure_no_sensitive_cloud_data("wa +62 812-3456-7890").is_err());
        assert!(ensure_no_sensitive_cloud_data("NIK 3201010101010001").is_err());
        assert!(ensure_no_sensitive_cloud_data("NPWP 01.234.567.8-901.000").is_err());
        assert!(ensure_no_sensitive_cloud_data("transfer BCA 1234567890").is_err());
        assert!(ensure_no_sensitive_cloud_data("password saya 123").is_err());
        assert!(ensure_no_sensitive_cloud_data("otp 482910").is_err());
    }

    #[test]
    fn rate_limiter_caps_and_resets_window() {
        let rl = RateLimiter::new(2, Duration::from_secs(10));
        let start = Instant::now();
        assert!(rl.check_at("user_1", start).is_ok());
        assert!(
            rl.check_at("user_1", start + Duration::from_secs(1))
                .is_ok()
        );
        assert_eq!(
            rl.check_at("user_1", start + Duration::from_secs(2))
                .unwrap_err()
                .code,
            ErrorCode::RateLimited
        );
        assert!(
            rl.check_at("user_1", start + Duration::from_secs(11))
                .is_ok()
        );
    }
}
