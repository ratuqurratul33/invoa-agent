mod report;
pub(super) use report::detail;
mod purchase;
use super::ResolvedProfile;
use axum::http::StatusCode;
pub(crate) use purchase::{parse as parse_purchase, record_purchase};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{PgConnection, Row};

pub(super) const APPROVAL: &str = "menus/{id}/hpp-approval";

#[derive(Debug)]
pub(crate) enum Error {
    Sql(sqlx::Error),
    Rejected(StatusCode, &'static str, &'static str),
}
impl From<sqlx::Error> for Error {
    fn from(e: sqlx::Error) -> Self {
        Self::Sql(e)
    }
}
fn invalid() -> Error {
    Error::Rejected(
        StatusCode::BAD_REQUEST,
        "VALIDATION_ERROR",
        "Periksa field, jumlah, satuan, dan harga.",
    )
}
fn stale() -> Error {
    Error::Rejected(
        StatusCode::CONFLICT,
        "STALE_DATA",
        "Harga sudah berubah. Muat ulang sebelum menyetujui.",
    )
}

pub(crate) struct Outcome {
    pub kind: &'static str,
    pub entity: String,
    pub before: Option<Value>,
    pub data: Value,
}

#[derive(Deserialize)]
#[serde(tag = "approval_type", rename_all = "snake_case", deny_unknown_fields)]
pub(super) enum Approval {
    BasePrice {
        ingredient_id: String,
        expected_version: i32,
    },
    SellingPrice {
        selling_price_rp: i64,
        expected_version: i32,
    },
}

pub(super) enum Command {
    Approval(Approval),
    Purchase(purchase::ValidatedPurchase),
}
pub(super) fn parse(resource: &str, body: &Value) -> Result<Command, Error> {
    if resource == "purchases" {
        return parse_purchase(body).map(Command::Purchase);
    }
    let command: Approval = serde_json::from_value(body.clone()).map_err(|_| invalid())?;
    match &command {
        Approval::BasePrice {
            ingredient_id,
            expected_version,
        } if *expected_version < 1 || ingredient_id.is_empty() => Err(invalid()),
        Approval::SellingPrice {
            selling_price_rp,
            expected_version,
        } if *expected_version < 1 || *selling_price_rp <= 0 => Err(invalid()),
        _ => Ok(Command::Approval(command)),
    }
}

pub(super) async fn execute(
    c: &mut PgConnection,
    scope: &ResolvedProfile,
    menu: &str,
    command: Command,
) -> Result<Outcome, Error> {
    let command = match command {
        Command::Purchase(req) => return record_purchase(c, scope, req, "manual").await,
        Command::Approval(approval) => approval,
    };
    let p = scope.profile_id();
    match command {
        Approval::BasePrice {
            ingredient_id,
            expected_version,
        } => {
            let old = sqlx::query(
                "SELECT i.price_version,i.base_unit_price_rp::text AS price,
 i.base_unit_price_rp=i.latest_purchase_price_rp AS unchanged
 FROM ingredients i WHERE i.profile_id=$1 AND i.id=$2 AND EXISTS (
 SELECT 1 FROM menu_compositions m JOIN recipe_lines l
 ON (m.profile_id,m.recipe_component_id)=(l.profile_id,l.recipe_component_id)
 WHERE m.profile_id=i.profile_id AND m.menu_item_id=$3 AND l.ingredient_id=i.id)
 FOR UPDATE OF i",
            )
            .bind(p)
            .bind(&ingredient_id)
            .bind(menu)
            .fetch_one(&mut *c)
            .await?;
            if old.try_get::<i32, _>("price_version")? != expected_version
                || old.try_get::<bool, _>("unchanged")?
            {
                return Err(stale());
            }
            let after = sqlx::query_scalar::<_, Value>(
                "UPDATE ingredients SET base_unit_price_rp=latest_purchase_price_rp,
 base_price_version=base_price_version+1,base_price_effective_at=now(),updated_at=now()
 WHERE profile_id=$1 AND id=$2 AND price_version=$3
 RETURNING jsonb_build_object('ingredient_id',id,'base_unit_price_rp',base_unit_price_rp,
 'price_version',price_version,'base_price_version',base_price_version)",
            )
            .bind(p)
            .bind(&ingredient_id)
            .bind(expected_version)
            .fetch_one(&mut *c)
            .await?;
            sqlx::query("INSERT INTO ingredient_price_histories
 (id,profile_id,ingredient_id,price_kind,unit_price_rp,source_channel,source_ref_id,base_price_version,approved_by)
 SELECT gen_random_uuid()::text,profile_id,id,'base_hpp',base_unit_price_rp,'manual',$3,base_price_version,$4
 FROM ingredients WHERE profile_id=$1 AND id=$2")
 .bind(p).bind(&ingredient_id).bind(menu).bind(scope.user_id()).execute(c).await?;
            Ok(Outcome {
                kind: "ingredients",
                entity: ingredient_id,
                before: Some(
                    json!({"base_unit_price_rp":old.try_get::<String,_>("price")?,"price_version":expected_version}),
                ),
                data: after,
            })
        }
        Approval::SellingPrice {
            selling_price_rp,
            expected_version,
        } => {
            let (price, version) = sqlx::query_as::<_, (i64, i32)>(
                "SELECT selling_price_rp,price_version FROM menu_items
 WHERE profile_id=$1 AND id=$2 FOR UPDATE",
            )
            .bind(p)
            .bind(menu)
            .fetch_one(&mut *c)
            .await?;
            if version != expected_version {
                return Err(stale());
            }
            if price == selling_price_rp {
                return Err(invalid());
            }
            let next = sqlx::query_scalar::<_, i32>(
                "UPDATE menu_items SET selling_price_rp=$3,updated_at=now()
 WHERE profile_id=$1 AND id=$2 AND price_version=$4 RETURNING price_version",
            )
            .bind(p)
            .bind(menu)
            .bind(selling_price_rp)
            .bind(version)
            .fetch_one(&mut *c)
            .await?;
            sqlx::query("INSERT INTO menu_price_histories(id,profile_id,menu_item_id,old_selling_price_rp,new_selling_price_rp,changed_by)
 VALUES(gen_random_uuid()::text,$1,$2,$3,$4,$5)").bind(p).bind(menu).bind(price).bind(selling_price_rp).bind(scope.user_id()).execute(c).await?;
            Ok(Outcome {
                kind: "menus",
                entity: menu.to_owned(),
                before: Some(json!({"selling_price_rp":price,"price_version":version})),
                data: json!({"menu_id":menu,"selling_price_rp":selling_price_rp,"price_version":next}),
            })
        }
    }
}
