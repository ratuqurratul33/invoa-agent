WITH parts AS (
 SELECT i.id, i.is_active AND r.is_active AND m.is_available AS usable,
 round(sum(l.qty*c.portions_per_menu*rl.qty_base/r.batch_portions),3) AS qty
 FROM invoice_lines l
 LEFT JOIN menu_items m ON m.profile_id=l.profile_id AND m.id=l.menu_item_id
 LEFT JOIN menu_compositions c ON c.profile_id=m.profile_id AND c.menu_item_id=m.id
 LEFT JOIN recipe_components r ON r.profile_id=c.profile_id AND r.id=c.recipe_component_id
 LEFT JOIN recipe_lines rl ON rl.profile_id=r.profile_id AND rl.recipe_component_id=r.id
 LEFT JOIN ingredients i ON i.profile_id=rl.profile_id AND i.id=rl.ingredient_id
 WHERE l.profile_id=$1 AND l.invoice_id=$2
 GROUP BY i.id,i.is_active,r.is_active,m.is_available
)
SELECT CASE WHEN bool_and(usable IS TRUE AND id IS NOT NULL AND qty>0)
 THEN jsonb_object_agg(id,qty) FILTER (WHERE id IS NOT NULL) END FROM parts
