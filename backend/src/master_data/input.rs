use serde::Deserialize;
use serde_json::{Number, Value};
use std::collections::HashSet;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Profile {
    pub name: Option<String>,
    pub address: Option<String>,
    pub business_phone: Option<String>,
    pub default_tax_enabled: Option<bool>,
    pub invoice_prefix: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Partner {
    pub email: Option<String>,
    pub name: Option<String>,
    pub role: Option<String>,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub note: Option<String>,
    pub active: Option<bool>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Ingredient {
    pub name: Option<String>,
    pub category: Option<String>,
    pub minimum_base: Option<Number>,
    pub base_unit: Option<String>,
    pub stock_base: Option<Number>,
    pub base_unit_price_rp: Option<Number>,
    pub active: Option<bool>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Menu {
    pub name: Option<String>,
    pub direct_other_cost_rp: Option<i64>,
    pub packaging_cost_rp: Option<i64>,
    pub selling_price_rp: Option<i64>,
    pub active: Option<bool>,
    pub batch_portions: Option<Number>,
    pub recipe: Option<Vec<Line>>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Line {
    pub ingredient_id: String,
    pub qty_base: Number,
}

pub(super) enum Change {
    Profile(Profile),
    Partner(Partner),
    Ingredient(Ingredient),
    Menu(Menu),
    Recipe(Vec<Line>, Number),
}

pub(super) fn decimal(n: &Number, scale: usize, positive: bool) -> bool {
    let s = n.to_string();
    let (whole, part) = s.split_once('.').unwrap_or((&s, ""));
    whole.bytes().all(|b| b.is_ascii_digit())
        && part.bytes().all(|b| b.is_ascii_digit())
        && whole.len() <= 14 - scale
        && part.trim_end_matches('0').len() <= scale
        && (!positive || s.bytes().any(|b| matches!(b, b'1'..=b'9')))
}
// Exact thousandths, after decimal(..., 3, true) has checked precision.
fn thousandths(n: &Number) -> Option<u64> {
    let s = n.to_string();
    let (whole, part) = s.split_once('.').unwrap_or((&s, ""));
    let fraction = format!("{:0<3}", part.trim_end_matches('0'));
    format!("{whole}{fraction}").parse().ok()
}
fn valid_lines(lines: &[Line]) -> bool {
    let mut seen = HashSet::new();
    lines.iter().all(|l| {
        !l.ingredient_id.trim().is_empty()
            && seen.insert(&l.ingredient_id)
            && decimal(&l.qty_base, 3, true)
    })
}

pub(crate) fn safe(s: &str) -> bool {
    !s.chars().any(char::is_control) && !invoa_agent_security::guard::has_unsafe_chars(s)
}
pub(super) fn normalize(v: &mut Value) -> bool {
    match v {
        Value::String(s) => {
            if !safe(s) {
                return false;
            }
            *s = s.trim().to_owned();
            true
        }
        Value::Object(o) => o.iter_mut().all(|(k, v)| safe(k) && normalize(v)),
        Value::Array(a) => a.iter_mut().all(normalize),
        _ => true,
    }
}
pub(super) fn parse(resource: &str, create: bool, mut body: Value) -> Option<Change> {
    let fields = body.as_object_mut()?;
    if !create && resource != "profile" {
        fields.remove("id")?;
    }
    if fields.is_empty()
        || fields.values().any(Value::is_null)
        || fields.get("name").is_some_and(|v| {
            v.as_str()
                .is_none_or(|s| s.trim().is_empty() || s.chars().count() > 120)
        })
    {
        return None;
    }
    match resource {
        "profile" => {
            let x: Profile = serde_json::from_value(body).ok()?;
            if x.address.as_ref().is_some_and(|v| v.len() > 300)
                || x.business_phone.as_ref().is_some_and(|v| v.len() > 32)
                || x.invoice_prefix.as_ref().is_some_and(|v| {
                    v.is_empty() || v.len() > 16 || v.contains(char::is_whitespace)
                })
            {
                return None;
            }
            Some(Change::Profile(x))
        }
        "partners" => {
            let x: Partner = serde_json::from_value(body).ok()?;
            if create {
                x.name.as_ref()?;
                x.role.as_ref()?;
            }
            if x.email
                .as_ref()
                .is_some_and(|v| v.len() > 254 || v.contains(char::is_whitespace))
            {
                return None;
            }
            if x.role
                .as_deref()
                .is_some_and(|r| !matches!(r, "customer" | "supplier" | "both"))
            {
                return None;
            }
            Some(Change::Partner(x))
        }
        "ingredients" => {
            let x: Ingredient = serde_json::from_value(body).ok()?;
            if create {
                x.name.as_ref()?;
                x.category.as_ref()?;
                x.minimum_base.as_ref()?;
                if !matches!(x.base_unit.as_deref()?, "g" | "ml" | "pcs")
                    || !decimal(x.stock_base.as_ref()?, 3, false)
                    || !decimal(x.base_unit_price_rp.as_ref()?, 4, true)
                {
                    return None;
                }
            } else if x.stock_base.is_some()
                || x.base_unit_price_rp.is_some()
                || x.base_unit.is_some()
            {
                return None;
            }
            if x.category
                .as_deref()
                .is_some_and(|v| !matches!(v, "Bahan" | "Kemasan" | "Operasional"))
                || x.minimum_base
                    .as_ref()
                    .is_some_and(|n| !decimal(n, 3, false))
            {
                return None;
            }
            Some(Change::Ingredient(x))
        }
        "menus" | "menus/recipe" => {
            let x: Menu = serde_json::from_value(body).ok()?;
            if x.direct_other_cost_rp.is_some_and(|p| p < 0)
                || x.packaging_cost_rp.is_some_and(|p| p < 0)
                || x.batch_portions
                    .as_ref()
                    .is_some_and(|n| !decimal(n, 3, true))
                || x.recipe.as_ref().is_some_and(|lines| !valid_lines(lines))
            {
                return None;
            }
            if let (Some(lines), Some(batch)) = (&x.recipe, &x.batch_portions) {
                for line in lines {
                    if thousandths(&line.qty_base)? * 2000 < thousandths(batch)? {
                        return None;
                    }
                }
            }
            if resource == "menus/recipe" {
                if x.recipe.as_ref().is_none_or(Vec::is_empty)
                    || x.name.is_some()
                    || x.active.is_some()
                    || x.direct_other_cost_rp.is_some()
                    || x.packaging_cost_rp.is_some()
                    || x.selling_price_rp.is_some()
                {
                    return None;
                }
                return Some(Change::Recipe(x.recipe?, x.batch_portions?));
            }
            if create {
                x.name.as_ref()?;
                x.batch_portions.as_ref()?;
                if x.selling_price_rp? <= 0 {
                    return None;
                }
            } else if x.selling_price_rp.is_some()
                || x.batch_portions.is_some()
                || x.recipe.is_some()
            {
                return None;
            }
            Some(Change::Menu(x))
        }
        _ => None,
    }
}
