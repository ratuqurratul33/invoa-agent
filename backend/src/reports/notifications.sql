WITH alerts AS (
 SELECT CASE WHEN due_date<today THEN 'overdue' ELSE 'due_soon' END AS kind,
 id AS ref_id, invoice_number AS label, due_date
 FROM invoices CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS today) d
 WHERE profile_id=$1 AND status='unpaid' AND due_date<=today+3
 UNION ALL
 SELECT CASE WHEN stock_base<=0 THEN 'out_of_stock' ELSE 'low_stock' END,id,name,NULL::date
 FROM ingredients WHERE profile_id=$1 AND is_active AND stock_base<=minimum_base
 UNION ALL
 SELECT 'price_changed',id,name,NULL::date FROM ingredients WHERE profile_id=$1 AND is_active
 AND latest_purchase_price_rp<>base_unit_price_rp
 UNION ALL
 SELECT DISTINCT 'hpp_review',m.id,m.name,NULL::date FROM menu_items m
 JOIN menu_compositions c ON (c.profile_id,c.menu_item_id)=(m.profile_id,m.id)
 JOIN recipe_lines l ON (l.profile_id,l.recipe_component_id)=(c.profile_id,c.recipe_component_id)
 JOIN ingredients i ON (i.profile_id,i.id)=(l.profile_id,l.ingredient_id)
 WHERE m.profile_id=$1 AND m.is_available AND i.is_active AND i.latest_purchase_price_rp<>i.base_unit_price_rp
)
SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY due_date,kind,ref_id),'[]') FROM alerts a
