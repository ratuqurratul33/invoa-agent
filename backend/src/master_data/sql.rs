pub(super) const RENAME_PROFILE: &str = "UPDATE business_profiles
SET name=$2,updated_at=now()
WHERE id=$1";

pub(super) const ADD_PARTNER: &str = "INSERT INTO partners(profile_id,id,name,role,phone,address,notes,is_active) VALUES($1,$2,$3,$4,$5,$6,$7,coalesce($8,true))";

pub(super) const UPDATE_PARTNER: &str = "UPDATE partners
SET name=coalesce($3,name),
    role=coalesce($4,role),
    phone=coalesce($5,phone),
    address=coalesce($6,address),
    notes=coalesce($7,notes),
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

pub(super) const ADD_MENU: &str = "INSERT INTO menu_items(profile_id,id,name,selling_price_rp,packaging_cost_rp,is_available) VALUES($1,$2,$3,$4,coalesce($5::bigint,0),coalesce($6,true))";

pub(super) const UPDATE_MENU: &str = "UPDATE menu_items
SET name=coalesce($3,name),
    packaging_cost_rp=coalesce($4,packaging_cost_rp),
    is_available=coalesce($5,is_available),updated_at=now()
WHERE profile_id=$1 AND id=$2";

pub(super) const TOUCH_MENU: &str = "UPDATE menu_items
SET updated_at=now()
WHERE profile_id=$1 AND id=$2
RETURNING id";

pub(super) const ADD_COMPONENT: &str = "INSERT INTO recipe_components(profile_id,id,name,batch_portions) VALUES($1,$2,$3,$4::text::numeric)";

pub(super) const ADD_LINE: &str =
    "INSERT INTO recipe_lines(id,profile_id,ingredient_id,recipe_component_id,qty_base)
SELECT gen_random_uuid()::text,profile_id,id,$3,$4::text::numeric
FROM ingredients
WHERE profile_id=$1 AND id=$2
RETURNING id";

pub(super) const UNLINK_RECIPE: &str = "DELETE
FROM menu_compositions
WHERE profile_id=$1 AND menu_item_id=$2";

pub(super) const LINK_RECIPE: &str = "INSERT INTO menu_compositions(id,profile_id,menu_item_id,recipe_component_id) VALUES(gen_random_uuid()::text,$1,$2,$3)";

pub(super) const AUDIT:&str="INSERT INTO audit_logs
(id,profile_id,actor_user_id,source_channel,action,entity_type,entity_id,before_json,after_json,outcome,trace_id)
VALUES(gen_random_uuid()::text,$1,$2,'manual',$3,$4,$5,$6,$7,'success',$8)";

pub(super) const MENU_SNAPSHOT: &str = "SELECT jsonb_build_object(
 'active',is_available,'selling_price_rp',selling_price_rp,'packaging_cost_rp',packaging_cost_rp,
 'components',(SELECT jsonb_agg(recipe_component_id ORDER BY recipe_component_id)
 FROM menu_compositions WHERE profile_id=$1 AND menu_item_id=$2))
FROM menu_items WHERE profile_id=$1 AND id=$2";
