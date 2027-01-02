use super::ResolvedProfile;
use crate::{
    errors::{self, Failure},
    master_data::success,
    state::AppState,
};
use axum::{
    extract::{rejection::QueryRejection, Path, Query, State},
    http::StatusCode,
    Extension, Json,
};
use invoa_hpp_calculator::{
    calculate_menu_hpp, ErrorCode, MenuHppRequest, SimulatedIngredientPrice,
};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(in crate::master_data) struct Options {
    target_food_cost_pct: Option<f64>,
}

// One PostgreSQL snapshot keeps the reviewed prices, versions and recipe consistent.
const SNAPSHOT: &str = r#"
WITH components AS (
 SELECT r.id,r.name,r.batch_portions,c.portions_per_menu
 FROM menu_compositions c JOIN recipe_components r
 ON (c.profile_id,c.recipe_component_id)=(r.profile_id,r.id)
 WHERE c.profile_id=$1 AND c.menu_item_id=$2
), lines AS (
 SELECT l.recipe_component_id,l.ingredient_id,l.qty_base,i.base_unit
 FROM recipe_lines l JOIN components c ON c.id=l.recipe_component_id
 JOIN ingredients i ON (i.profile_id,i.id)=(l.profile_id,l.ingredient_id)
 WHERE l.profile_id=$1
), materials AS (
 SELECT i.id,i.name,i.base_unit,i.base_unit_price_rp,i.latest_purchase_price_rp,
 i.base_price_effective_at,i.price_version FROM ingredients i
 WHERE i.profile_id=$1 AND i.id IN (SELECT ingredient_id FROM lines)
)
SELECT jsonb_build_object(
 'menu_id',m.id,'menu_name',m.name,'selling_price_rp',m.selling_price_rp,
 'packaging_cost_rp',m.packaging_cost_rp,'direct_other_cost_rp',m.direct_other_cost_rp,
 'price_version',m.price_version,
 'discounts',ARRAY(SELECT ci.discount_amount_rp FROM campaign_items ci JOIN campaigns c
 ON (ci.profile_id,ci.campaign_id)=(c.profile_id,c.id)
 WHERE ci.profile_id=m.profile_id AND ci.menu_item_id=m.id AND c.status='active'
 AND (now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN c.start_date AND c.end_date),
 'ingredients',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM materials i),'[]'),
 'components',coalesce((SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object('lines',
 coalesce((SELECT jsonb_agg(jsonb_build_object('ingredient_id',l.ingredient_id,'qty',l.qty_base,'unit',l.base_unit)
 ORDER BY l.ingredient_id) FROM lines l WHERE l.recipe_component_id=c.id),'[]')) ORDER BY c.id)
 FROM components c),'[]'))
FROM menu_items m WHERE m.profile_id=$1 AND m.id=$2
"#;

pub(in crate::master_data) async fn detail(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
    Path(menu): Path<String>,
    query: Result<Query<Options>, QueryRejection>,
) -> Result<Json<Value>, Failure> {
    let bad = || {
        errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Target food cost harus 1 sampai 99 persen.",
        )
    };
    if !super::super::input::safe(&menu) {
        return Err(errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "ID menu tidak valid.",
        ));
    }
    let target = query
        .map_err(|_| bad())?
        .0
        .target_food_cost_pct
        .unwrap_or(40.0);
    if !(1.0..=99.0).contains(&target) {
        return Err(bad());
    }
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let unavailable = || {
        errors::failure(
            id,
            StatusCode::SERVICE_UNAVAILABLE,
            "DATA_UNAVAILABLE",
            "Data HPP belum tersedia.",
        )
    };
    let mut raw = sqlx::query_scalar::<_, Value>(SNAPSHOT)
        .bind(scope.profile_id())
        .bind(menu)
        .fetch_optional(pool)
        .await
        .map_err(|e| errors::database(id, e))?
        .ok_or_else(|| {
            errors::failure(
                id,
                StatusCode::NOT_FOUND,
                "NOT_FOUND",
                "Menu tidak ditemukan.",
            )
        })?;
    let discounts = raw["discounts"].as_array().ok_or_else(unavailable)?;
    if discounts.len() > 1 {
        return Err(errors::failure(
            id,
            StatusCode::CONFLICT,
            "AMBIGUOUS_DATA",
            "Ada beberapa campaign aktif untuk menu ini.",
        ));
    }
    raw["campaign_discount_rp"] = discounts.first().cloned().unwrap_or(Value::Null);
    let mut request: MenuHppRequest =
        serde_json::from_value(raw.clone()).map_err(|_| unavailable())?;
    request.simulation.target_food_cost_pct = Some(target);
    request.simulation.ingredient_price_overrides = request
        .ingredients
        .iter()
        .filter_map(|i| {
            let latest = i.latest_purchase_price_rp?;
            (latest != i.base_unit_price_rp).then(|| SimulatedIngredientPrice {
                ingredient_id: i.id.clone(),
                unit_price_rp: latest,
            })
        })
        .collect();
    let report = calculate_menu_hpp(&request).map_err(|e| {
        let code = match e.code {
            ErrorCode::RecipeRequired => "RECIPE_REQUIRED",
            ErrorCode::UnitMismatch => "UNIT_MISMATCH",
            _ => "VALIDATION_ERROR",
        };
        errors::failure(
            id,
            StatusCode::UNPROCESSABLE_ENTITY,
            code,
            "Periksa komposisi, satuan, dan biaya resep.",
        )
    })?;
    let mut data = json!(report);
    for field in ["price_version", "ingredients", "components"] {
        data[field] = raw[field].take();
    }
    Ok(success(id, data))
}
