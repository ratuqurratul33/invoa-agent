use super::{Catalog, ResolvedProfile};
use serde_json::Value;
use sqlx::PgConnection;

const PARTNERS: &str = r#"
SELECT json_strip_nulls(row_to_json(item))::text FROM (
 SELECT p.id,p.name,p.role,COALESCE(p.phone,'') AS phone,p.address,p.email,p.notes AS note,
 p.is_active AS active,
 (EXISTS (SELECT 1 FROM invoices i WHERE i.profile_id=p.profile_id AND i.customer_id=p.id)
 OR EXISTS (SELECT 1 FROM purchases x WHERE x.profile_id=p.profile_id AND x.supplier_id=p.id))
 AS used_in_transaction
 FROM partners p WHERE p.profile_id=$1 AND ($2::text IS NULL OR p.role IN ($2,'both'))
) item ORDER BY item.name,item.id"#;

const CASH: &str = r#"
SELECT row_to_json(item)::text FROM (
 SELECT id,name,account_type AS type,opening_balance_rp,opening_balance_date,balance_rp,is_active AS active
 FROM cash_accounts WHERE profile_id=$1
) item ORDER BY item.name,item.id"#;

const INGREDIENTS: &str = r#"
SELECT row_to_json(item)::text FROM (
 SELECT id,name,category,base_unit,stock_base,minimum_base,base_unit_price_rp,
 latest_purchase_price_rp,price_version,base_price_version,is_active AS active
 FROM ingredients WHERE profile_id=$1
) item ORDER BY item.name,item.id"#;

// Preserve a simple batch for editing. Normalize multi-component menus to one portion.
const MENUS: &str = r#"
SELECT row_to_json(item)::text FROM (
 SELECT m.id,m.name,m.price_version,m.selling_price_rp,m.packaging_cost_rp,m.direct_other_cost_rp,
 m.is_available AS active,b.batch_portions,
 COALESCE((SELECT json_agg(line ORDER BY line.ingredient_id) FROM (
   SELECT l.ingredient_id,trim_scale(round(SUM(l.qty_base*c.portions_per_menu*b.batch_portions/r.batch_portions),3)) AS qty_base
   FROM menu_compositions c
   JOIN recipe_components r ON (r.profile_id,r.id)=(c.profile_id,c.recipe_component_id)
   JOIN recipe_lines l ON (l.profile_id,l.recipe_component_id)=(r.profile_id,r.id)
   WHERE c.profile_id=m.profile_id AND c.menu_item_id=m.id GROUP BY l.ingredient_id
 ) line),'[]'::json) AS recipe
 FROM menu_items m CROSS JOIN LATERAL (
   SELECT CASE WHEN count(*)=1 AND min(c.portions_per_menu)=1 THEN min(r.batch_portions)
     ELSE 1 END AS batch_portions
   FROM menu_compositions c JOIN recipe_components r
     ON (r.profile_id,r.id)=(c.profile_id,c.recipe_component_id)
   WHERE c.profile_id=m.profile_id AND c.menu_item_id=m.id
 ) b WHERE m.profile_id=$1
) item ORDER BY item.name,item.id"#;

pub(super) async fn list(
    conn: &mut PgConnection,
    profile: &ResolvedProfile,
    catalog: Catalog,
    role: Option<&str>,
) -> Result<Vec<Value>, sqlx::Error> {
    let sql = match catalog {
        Catalog::Partners => PARTNERS,
        Catalog::Ingredients => INGREDIENTS,
        Catalog::Menus => MENUS,
        Catalog::Cash => CASH,
    };
    let mut query = sqlx::query_scalar::<_, String>(sql).bind(profile.profile_id());
    if matches!(catalog, Catalog::Partners) {
        query = query.bind(role);
    }
    query
        .fetch_all(conn)
        .await?
        .into_iter()
        .map(|row| serde_json::from_str(&row).map_err(|e| sqlx::Error::Decode(Box::new(e))))
        .collect()
}
