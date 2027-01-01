use crate::{
    auth::ProfileScope,
    error::{ApiError, ErrorCode},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;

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

/// Balances read under row locks in the same transaction that will write.
#[derive(Debug, Clone, Copy)]
pub struct LiveBalances {
    pub cash_rp: i64,
    /// Whole base units of the purchased ingredient. `None` when no stock moves.
    pub stock_base: Option<i64>,
}

/// Lifecycle columns of a stored draft.
#[derive(Debug, Clone, Copy)]
pub struct DraftState<'a> {
    pub profile_id: &'a str,
    pub status: DraftStatus,
    pub version: u32,
    /// Computed by the database clock, never by the client.
    pub expired: bool,
}

/// Shared gate for revise, cancel and approve: owner, open status, lifetime, version.
///
/// Stored replays must be looked up after the owner check but before this call.
/// Otherwise a legitimate retry of a committed approval is reported as a duplicate.
pub fn ensure_open(
    draft: DraftState<'_>,
    scope: &ProfileScope,
    expected_version: u32,
) -> Result<(), ApiError> {
    scope.ensure_profile(draft.profile_id)?;
    match draft.status {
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
        DraftStatus::Expired => return Err(plan_expired()),
    }
    if draft.expired {
        return Err(plan_expired());
    }
    if draft.version != expected_version {
        return Err(ApiError::new(
            ErrorCode::ConflictVersion,
            "Versi draft berubah. Muat ulang pratinjau terbaru.",
        ));
    }
    Ok(())
}

fn plan_expired() -> ApiError {
    ApiError::new(
        ErrorCode::PlanExpired,
        "Pratinjau sudah kedaluwarsa. Buat ulang pratinjau sebelum menyimpan.",
    )
}

/// Extra approval check. Any balance change since the preview requires a new review.
pub fn ensure_balances(impact: &DraftImpact, live: LiveBalances) -> Result<(), ApiError> {
    if live.cash_rp != impact.cash_before_rp || live.stock_base != impact.stock_before_base {
        return Err(ApiError::new(
            ErrorCode::ConflictVersion,
            "Saldo kas atau stok berubah sejak pratinjau dibuat. Tinjau ulang draft.",
        ));
    }
    if impact.cash_after_rp < 0 {
        return Err(ApiError::new(
            ErrorCode::InsufficientBalance,
            "Saldo kas tidak mencukupi untuk transaksi ini.",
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
        .ok_or_else(|| {
            ApiError::new(ErrorCode::InvalidInput, "Perhitungan harga satuan meluap.")
        })?;
    let simulated_price_per_1000_base_rp = total
        .checked_mul(1000)
        .and_then(|v| v.checked_add(qty / 2))
        .map(|v| (v / qty) as u64)
        .ok_or_else(|| {
            ApiError::new(ErrorCode::InvalidInput, "Perhitungan harga per kg meluap.")
        })?;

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
        requires_separate_hpp_approval: simulated_unit_price_scaled
            != active_base_unit_price_scaled,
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
    }

    fn scope(profile_id: &str) -> ProfileScope {
        ProfileScope::from_lookup("user_owner_mochi", profile_id).unwrap()
    }

    const OPEN: DraftState = DraftState {
        profile_id: "profile_mochi_hipud_demo",
        status: DraftStatus::AwaitingApproval,
        version: 1,
        expired: false,
    };

    fn code(draft: DraftState, profile_id: &str, version: u32) -> ErrorCode {
        ensure_open(draft, &scope(profile_id), version)
            .unwrap_err()
            .code
    }

    #[test]
    fn open_draft_requires_owner_lifetime_and_version() {
        let own = OPEN.profile_id;
        assert!(ensure_open(OPEN, &scope(own), 1).is_ok());
        assert_eq!(code(OPEN, own, 2), ErrorCode::ConflictVersion);
        let expired = DraftState {
            expired: true,
            ..OPEN
        };
        assert_eq!(code(expired, own, 1), ErrorCode::PlanExpired);
        for (status, expected) in [
            (DraftStatus::Approved, ErrorCode::DuplicateRequest),
            (DraftStatus::Cancelled, ErrorCode::ConflictVersion),
            (DraftStatus::Expired, ErrorCode::PlanExpired),
        ] {
            let closed = DraftState { status, ..OPEN };
            assert_eq!(code(closed, own, 1), expected);
            // Other profiles must not learn the status of a draft.
            let other = code(closed, "profile_other_shop", 1);
            assert_eq!(other, ErrorCode::ForbiddenProfile);
        }
    }

    #[test]
    fn rejects_changed_balances_insufficient_cash_and_overflow() {
        let preview = |cash| {
            preview_purchase_impact(cash, 5_000, 10_000, 175_000, 15 * PRICE_SCALE, Some("g"))
                .unwrap()
                .impact
        };
        let live = |cash_rp, stock_base| LiveBalances {
            cash_rp,
            stock_base,
        };
        let impact = preview(1_000_000);
        assert!(ensure_balances(&impact, live(1_000_000, Some(5_000))).is_ok());
        for changed in [
            live(999_999, Some(5_000)),
            live(1_000_000, Some(4_999)),
            live(1_000_000, None),
        ] {
            let error = ensure_balances(&impact, changed).unwrap_err();
            assert_eq!(error.code, ErrorCode::ConflictVersion);
        }
        let error = ensure_balances(&preview(100_000), live(100_000, Some(5_000)));
        assert_eq!(error.unwrap_err().code, ErrorCode::InsufficientBalance);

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
