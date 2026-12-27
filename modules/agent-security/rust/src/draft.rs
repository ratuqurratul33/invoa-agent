use crate::error::{ApiError, ErrorCode};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;

/// Compatible with `PRICE_SCALE = 10_000` in the HPP calculator / OCR-CSV modules.
pub const PRICE_SCALE: u128 = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DraftStatus {
    AwaitingApproval,
    Approved,
    Cancelled,
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ToolStepStatus {
    Done,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolStep {
    pub tool: String,
    pub label: String,
    pub source: String,
    pub status: ToolStepStatus,
}

/// Mirrors `web/src/types.ts` (`DraftImpact`) and `contracts/api-contract.md`.
/// `active_hpp_rp` / `simulated_hpp_rp` hold **menu HPP per portion** populated
/// by the HPP calculator (never raw per-gram ingredient price).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DraftImpact {
    pub cash_before_rp: i64,
    pub cash_after_rp: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stock_before_base: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stock_after_base: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stock_unit: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_hpp_rp: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub simulated_hpp_rp: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_food_cost_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub simulated_food_cost_pct: Option<f64>,
    /// Always true when purchase unit price differs from active base price (BR-08/BR-09).
    pub requires_separate_hpp_approval: bool,
}

/// Full serialized draft contract shared with `ApprovalPanel.tsx`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DraftPlan {
    pub id: String,
    pub profile_id: String,
    pub version: u32,
    pub status: DraftStatus,
    pub action: String,
    pub title: String,
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quantity: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    pub amount_rp: i64,
    pub impact: DraftImpact,
    pub steps: Vec<ToolStep>,
    pub payload: Value,
}

/// Output of `preview_purchase_impact`: keeps ingredient unit price separate
/// from menu-level HPP per portion.
#[derive(Debug, Clone)]
pub struct PurchaseImpactPreview {
    pub impact: DraftImpact,
    /// Purchase price scaled by `PRICE_SCALE` per base unit (e.g. Rp17,5/g -> 175_000).
    pub simulated_unit_price_scaled: u128,
    /// Rounded equivalent per 1.000 base units (e.g. Rp17.500/kg).
    pub simulated_price_per_1000_base_rp: u64,
}

/// Validates state transitions, profile isolation, optimistic version locking,
/// and idempotency before the database transaction executes.
#[derive(Default)]
pub struct IdempotencyLedger {
    processed: HashSet<(String, String)>,
}

impl IdempotencyLedger {
    /// Checks whether `(profile_id, idempotency_key)` was already committed.
    /// Returns `Ok(true)` if newly claimed, `Ok(false)` if safely replayed.
    pub fn claim(&mut self, profile_id: &str, idempotency_key: &str) -> Result<bool, ApiError> {
        let key = idempotency_key.trim();
        if key.is_empty() || key.len() > 128 {
            return Err(ApiError::new(
                ErrorCode::InvalidInput,
                "Idempotency-Key tidak valid.",
            ));
        }
        Ok(self
            .processed
            .insert((profile_id.to_string(), key.to_string())))
    }
}

pub fn validate_approval(
    plan: &DraftPlan,
    session_profile_id: &str,
    expected_version: u32,
    current_cash_rp: i64,
) -> Result<(), ApiError> {
    if plan.profile_id != session_profile_id {
        return Err(ApiError::forbidden_profile());
    }
    match plan.status {
        DraftStatus::AwaitingApproval => {}
        DraftStatus::Approved => {
            return Err(ApiError::new(
                ErrorCode::DuplicateRequest,
                "Rencana sudah disetujui sebelumnya.",
            ));
        }
        DraftStatus::Cancelled => {
            return Err(ApiError::new(
                ErrorCode::ConflictVersion,
                "Rencana sudah dibatalkan.",
            ));
        }
        DraftStatus::Expired => {
            return Err(ApiError::new(
                ErrorCode::ConflictVersion,
                "Pratinjau sudah kedaluwarsa. Buat ulang pratinjau sebelum menyimpan.",
            ));
        }
    }
    if plan.version != expected_version {
        return Err(ApiError::new(
            ErrorCode::ConflictVersion,
            "Versi draft berubah. Muat ulang pratinjau terbaru.",
        ));
    }
    if plan.impact.cash_after_rp < 0 {
        return Err(ApiError::new(
            ErrorCode::InsufficientBalance,
            "Saldo kas tidak mencukupi untuk transaksi ini.",
        ));
    }
    if current_cash_rp != plan.impact.cash_before_rp {
        return Err(ApiError::new(
            ErrorCode::ConflictVersion,
            "Saldo kas berubah sejak pratinjau dibuat. Tinjau ulang draft.",
        ));
    }
    Ok(())
}

/// Computes purchase cash/stock impact using checked integer arithmetic and
/// exact `PRICE_SCALE` unit pricing without mutating or conflating menu HPP.
/// Populate `impact.active_hpp_rp` / `impact.simulated_hpp_rp` from the HPP
/// calculator service for affected menus.
pub fn preview_purchase_impact(
    cash_before_rp: i64,
    stock_before_base: i64,
    qty_base: i64,
    total_price_rp: i64,
    active_base_unit_price_scaled: u128,
    stock_unit: Option<&str>,
) -> Result<PurchaseImpactPreview, ApiError> {
    if qty_base <= 0 || total_price_rp <= 0 {
        return Err(ApiError::new(
            ErrorCode::InvalidInput,
            "Jumlah dan nominal pembelian harus lebih besar dari nol.",
        ));
    }
    let cash_after_rp = cash_before_rp
        .checked_sub(total_price_rp)
        .ok_or_else(|| ApiError::new(ErrorCode::InvalidInput, "Perhitungan kas meluap."))?;
    let stock_after_base = stock_before_base
        .checked_add(qty_base)
        .ok_or_else(|| ApiError::new(ErrorCode::InvalidInput, "Perhitungan stok meluap."))?;

    let qty = qty_base as u128;
    let total = total_price_rp as u128;
    let simulated_unit_price_scaled = total
        .checked_mul(PRICE_SCALE)
        .and_then(|v| v.checked_add(qty / 2))
        .map(|v| v / qty)
        .ok_or_else(|| ApiError::new(ErrorCode::InvalidInput, "Perhitungan harga satuan meluap."))?;
    let simulated_price_per_1000_base_rp = total
        .checked_mul(1000)
        .and_then(|v| v.checked_add(qty / 2))
        .map(|v| (v / qty) as u64)
        .ok_or_else(|| ApiError::new(ErrorCode::InvalidInput, "Perhitungan harga per kg meluap."))?;

    let impact = DraftImpact {
        cash_before_rp,
        cash_after_rp,
        stock_before_base: Some(stock_before_base),
        stock_after_base: Some(stock_after_base),
        stock_unit: stock_unit.map(str::to_string),
        active_hpp_rp: None,
        simulated_hpp_rp: None,
        active_food_cost_pct: None,
        simulated_food_cost_pct: None,
        requires_separate_hpp_approval: simulated_unit_price_scaled != active_base_unit_price_scaled,
    };
    Ok(PurchaseImpactPreview {
        impact,
        simulated_unit_price_scaled,
        simulated_price_per_1000_base_rp,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample_plan(impact: DraftImpact, status: DraftStatus) -> DraftPlan {
        DraftPlan {
            id: "draft_01".into(),
            profile_id: "profile_mochi_hipud_demo".into(),
            version: 1,
            status,
            action: "prepare_purchase_draft".into(),
            title: "Pembelian Gula Pasir".into(),
            summary: "Beli Gula Pasir 10 kg seharga Rp175.000".into(),
            quantity: Some(10.0),
            unit: Some("kg".into()),
            amount_rp: 175_000,
            impact,
            steps: vec![ToolStep {
                tool: "read_ingredients_stock".into(),
                label: "Membaca stok Gula Pasir".into(),
                source: "Database profil aktif".into(),
                status: ToolStepStatus::Done,
            }],
            payload: json!({
                "ingredient_id": "ing_gula",
                "quantity": 10,
                "unit": "kg",
                "total_price_rp": 175_000
            }),
        }
    }

    #[test]
    fn mochi_hipud_purchase_keeps_exact_unit_price_and_leaves_menu_hpp_separate() {
        // Seed: saldo Rp1.000.000, gula 5 kg (5000 g), harga dasar Rp15/g (150_000 scaled)
        // Beli 10 kg (10000 g) senilai Rp175.000 -> Rp17,5/g (175_000 scaled) / Rp17.500/kg
        let preview = preview_purchase_impact(
            1_000_000,
            5_000,
            10_000,
            175_000,
            15 * PRICE_SCALE,
            Some("g"),
        )
        .unwrap();

        assert_eq!(preview.impact.cash_after_rp, 825_000);
        assert_eq!(preview.impact.stock_after_base, Some(15_000));
        assert_eq!(preview.simulated_unit_price_scaled, 175_000); // exact Rp17,5/g
        assert_eq!(preview.simulated_price_per_1000_base_rp, 17_500);
        assert_eq!(preview.impact.active_hpp_rp, None);
        assert_eq!(preview.impact.simulated_hpp_rp, None);
        assert!(preview.impact.requires_separate_hpp_approval);

        let plan = sample_plan(preview.impact, DraftStatus::AwaitingApproval);
        assert!(validate_approval(&plan, "profile_mochi_hipud_demo", 1, 1_000_000).is_ok());
        assert_eq!(
            validate_approval(&plan, "other_profile", 1, 1_000_000)
                .unwrap_err()
                .code,
            ErrorCode::ForbiddenProfile
        );
        assert_eq!(
            validate_approval(&plan, "profile_mochi_hipud_demo", 2, 1_000_000)
                .unwrap_err()
                .code,
            ErrorCode::ConflictVersion
        );

        let mut ledger = IdempotencyLedger::default();
        assert_eq!(ledger.claim("profile_mochi_hipud_demo", "idem_1"), Ok(true));
        assert_eq!(ledger.claim("profile_mochi_hipud_demo", "idem_1"), Ok(false));
    }

    #[test]
    fn rejects_already_approved_cancelled_expired_insufficient_and_overflow() {
        let preview =
            preview_purchase_impact(100_000, 5_000, 10_000, 175_000, 15 * PRICE_SCALE, Some("g"))
                .unwrap();

        let approved = sample_plan(preview.impact.clone(), DraftStatus::Approved);
        assert_eq!(
            validate_approval(&approved, "profile_mochi_hipud_demo", 1, 100_000)
                .unwrap_err()
                .code,
            ErrorCode::DuplicateRequest
        );

        let cancelled = sample_plan(preview.impact.clone(), DraftStatus::Cancelled);
        assert_eq!(
            validate_approval(&cancelled, "profile_mochi_hipud_demo", 1, 100_000)
                .unwrap_err()
                .code,
            ErrorCode::ConflictVersion
        );

        let expired = sample_plan(preview.impact.clone(), DraftStatus::Expired);
        assert_eq!(
            validate_approval(&expired, "profile_mochi_hipud_demo", 1, 100_000)
                .unwrap_err()
                .code,
            ErrorCode::ConflictVersion
        );

        let insufficient = sample_plan(preview.impact, DraftStatus::AwaitingApproval);
        assert_eq!(
            validate_approval(&insufficient, "profile_mochi_hipud_demo", 1, 100_000)
                .unwrap_err()
                .code,
            ErrorCode::InsufficientBalance
        );

        assert_eq!(
            preview_purchase_impact(i64::MIN, 5_000, 10_000, 1, 15 * PRICE_SCALE, Some("g"))
                .unwrap_err()
                .code,
            ErrorCode::InvalidInput
        );
        assert_eq!(
            preview_purchase_impact(1_000, i64::MAX, 1, 100, 15 * PRICE_SCALE, Some("g"))
                .unwrap_err()
                .code,
            ErrorCode::InvalidInput
        );
    }
}
