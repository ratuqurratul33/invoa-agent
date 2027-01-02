pub(super) const RENAME_PROFILE: &str = "UPDATE business_profiles
SET name=coalesce($2,name),address=nullif(coalesce($3,address),''),business_phone=nullif(coalesce($4,business_phone),''),invoice_prefix=coalesce($5,invoice_prefix),default_tax_enabled=coalesce($6,default_tax_enabled),updated_at=now()
WHERE id=$1";

pub(super) const ADD_PARTNER: &str = "INSERT INTO partners(profile_id,id,name,role,phone,address,notes,is_active,email) VALUES($1,$2,$3,$4,$5,$6,$7,coalesce($8,true),nullif($9,''))";

pub(super) const UPDATE_PARTNER: &str = "UPDATE partners
SET name=coalesce($3,name),
    role=coalesce($4,role),
    phone=coalesce($5,phone),
    address=nullif(coalesce($6,address),''),
    notes=nullif(coalesce($7,notes),''),email=nullif(coalesce($9,email),''),
    is_active=coalesce($8,is_active),updated_at=now()
WHERE profile_id=$1 AND id=$2";

pub(super) const ADD_INGREDIENT: &str = "INSERT INTO ingredients(profile_id,id,name,category,base_unit,stock_base,minimum_base,base_unit_price_rp,latest_purchase_price_rp,is_active)
VALUES($1,$2,$3,$4,$5,$6::text::numeric,$7::text::numeric,$8::text::numeric,$8::text::numeric,coalesce($9,true))";

pub(super) const OPEN_STOCK: &str =
    "INSERT INTO stock_movements(id,profile_id,ingredient_id,source_type,source_id,qty_delta_base)
SELECT gen_random_uuid()::text,profile_id,id,'opening_stock',id,stock_base
FROM ingredients
WHERE profile_id=$1 AND id=$2 AND stock_base>0";

pub(super) const INITIAL_PRICE: &str = "INSERT INTO ingredient_price_histories(id,profile_id,ingredient_id,price_kind,unit_price_rp,source_channel,base_price_version,approved_by)
SELECT gen_random_uuid()::text,profile_id,id,'base_hpp',base_unit_price_rp,'manual',base_price_version,$3
FROM ingredients
WHERE profile_id=$1 AND id=$2";

pub(super) const UPDATE_INGREDIENT: &str = "UPDATE ingredients
SET name=coalesce($3,name),
    category=coalesce($4,category),
    minimum_base=coalesce($5::text::numeric,minimum_base),
    is_active=coalesce($6,is_active),updated_at=now()
WHERE profile_id=$1 AND id=$2";

pub(super) const ADD_MENU: &str = "INSERT INTO menu_items(profile_id,id,name,selling_price_rp,packaging_cost_rp,is_available,direct_other_cost_rp) VALUES($1,$2,$3,$4,coalesce($5::bigint,0),coalesce($6,true),coalesce($7::bigint,0))";

pub(super) const UPDATE_MENU: &str = "UPDATE menu_items
SET name=coalesce($3,name),
    packaging_cost_rp=coalesce($4,packaging_cost_rp),
    direct_other_cost_rp=coalesce($6,direct_other_cost_rp),is_available=coalesce($5,is_available),updated_at=now()
WHERE profile_id=$1 AND id=$2";

pub(super) const TOUCH_MENU: &str = "UPDATE menu_items
SET updated_at=now()
WHERE profile_id=$1 AND id=$2
RETURNING id";

pub(super) const ADD_COMPONENT: &str = "INSERT INTO recipe_components(profile_id,id,name,batch_portions) SELECT $1,$2,concat('Resep ',name,' · ',left($2,8)),$4::text::numeric FROM menu_items WHERE profile_id=$1 AND id=$3";

pub(super) const ADD_LINE: &str =
    "INSERT INTO recipe_lines(id,profile_id,ingredient_id,recipe_component_id,qty_base)
SELECT gen_random_uuid()::text,profile_id,id,$3,$4::text::numeric
FROM ingredients
WHERE profile_id=$1 AND id=$2 AND is_active
RETURNING id";

pub(super) const UNLINK_RECIPE: &str = "DELETE
FROM menu_compositions
WHERE profile_id=$1 AND menu_item_id=$2 RETURNING recipe_component_id";

pub(super) const LINK_RECIPE: &str = "INSERT INTO menu_compositions(id,profile_id,menu_item_id,recipe_component_id) VALUES(gen_random_uuid()::text,$1,$2,$3)";

pub(super) const AUDIT:&str="INSERT INTO audit_logs
(id,profile_id,actor_user_id,source_channel,action,entity_type,entity_id,before_json,after_json,outcome,trace_id)
VALUES(gen_random_uuid()::text,$1,$2,'manual',$3,$4,$5,$6,$7,'success',$8)";

pub(super) const MENU_SNAPSHOT: &str = "SELECT jsonb_build_object(
 'name',name,'active',is_available,'selling_price_rp',selling_price_rp,'packaging_cost_rp',packaging_cost_rp,'direct_other_cost_rp',direct_other_cost_rp,
 'components',(SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'batch_portions',r.batch_portions,'portions_per_menu',c.portions_per_menu,
 'lines',(SELECT jsonb_agg(jsonb_build_object('ingredient_id',ingredient_id,'qty_base',qty_base) ORDER BY ingredient_id)
 FROM recipe_lines WHERE profile_id=$1 AND recipe_component_id=r.id)) ORDER BY r.id)
 FROM menu_compositions c JOIN recipe_components r ON r.profile_id=c.profile_id AND r.id=c.recipe_component_id WHERE c.profile_id=$1 AND c.menu_item_id=$2))
FROM menu_items WHERE profile_id=$1 AND id=$2";

pub(super) const ROLE_IN_USE: &str = "SELECT
 ($3='supplier' AND EXISTS(SELECT FROM invoices WHERE profile_id=$1 AND customer_id=$2))
 OR ($3='customer' AND EXISTS(SELECT FROM purchases WHERE profile_id=$1 AND supplier_id=$2))";
pub(super) const CLEAN_RECIPE: &str = "DELETE FROM recipe_components r
 WHERE r.profile_id=$1 AND r.id=ANY($2) AND NOT EXISTS
 (SELECT FROM menu_compositions c WHERE c.profile_id=r.profile_id AND c.recipe_component_id=r.id)";
