use super::commerce;
use super::{
    cash,
    input::{self, Change, Line},
    inventory, sql, success, ResolvedProfile,
};
use crate::invoices;
use crate::{
    errors::{self, Failure},
    state::AppState,
};
use axum::{
    extract::{rejection::JsonRejection, MatchedPath, State},
    http::{Method, StatusCode},
    Extension, Json,
};
use invoa_agent_security::auth::Session;
use serde_json::{json, Number, Value};
use sqlx::PgConnection;
use uuid::Uuid;

pub(super) async fn handle(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ResolvedProfile>,
    Extension(session): Extension<Session>,
    Extension(key): Extension<String>,
    (path, method, params): (MatchedPath, Method, Option<axum::extract::Path<String>>),
    body: Result<Json<Value>, JsonRejection>,
) -> Result<Json<Value>, Failure> {
    let invalid = || {
        errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Periksa field, ID, satuan dan nilai permintaan.",
        )
    };
    let Json(mut body) = body.map_err(|e| {
        if e.status() == StatusCode::PAYLOAD_TOO_LARGE {
            errors::failure(
                id,
                e.status(),
                "VALIDATION_ERROR",
                "Ukuran permintaan melebihi 256 KiB.",
            )
        } else {
            invalid()
        }
    })?;
    if !input::normalize(&mut body) {
        return Err(invalid());
    }
    let resource = path.as_str().strip_prefix("/api/v1/").ok_or_else(invalid)?;
    let create = method == Method::POST;
    let target = if resource == inventory::APPROVAL || resource.starts_with("invoices/{id}/") {
        params
            .as_ref()
            .map(|v| v.0.as_str())
            .filter(|s| input::safe(s) && !s.trim().is_empty())
            .ok_or_else(invalid)?
    } else if create || matches!(resource, "profile" | "settings" | "settings/tax") {
        scope.profile_id()
    } else {
        body["id"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(invalid)?
    };
    let op = format!("{method} {resource}");
    if resource == "menus/recipe"
        && body
            .get("recipe")
            .and_then(Value::as_array)
            .is_none_or(Vec::is_empty)
    {
        return Err(errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "RECIPE_REQUIRED",
            "Resep wajib memiliki minimal satu bahan.",
        ));
    }
    enum Mutation {
        Commerce,
        Expense(cash::Expense),
        Inventory(inventory::Command),
        Invoice(Box<invoices::Command>),
        Catalog(Change),
    }
    let write_error = |e| match e {
        inventory::Error::Sql(err) => errors::database(id, err),
        inventory::Error::Rejected(status, code, message) => {
            errors::failure(id, status, code, message)
        }
    };
    let mutation = if matches!(resource, "campaigns" | "settings" | "settings/tax") {
        Mutation::Commerce
    } else if resource == "expenses" {
        Mutation::Expense(cash::parse(&body).ok_or_else(invalid)?)
    } else if resource.starts_with("invoices") {
        Mutation::Invoice(Box::new(
            invoices::parse(resource, &body).map_err(write_error)?,
        ))
    } else if matches!(resource, inventory::APPROVAL | "purchases") {
        Mutation::Inventory(inventory::parse(resource, &body).map_err(write_error)?)
    } else {
        Mutation::Catalog(input::parse(resource, create, body.clone()).ok_or_else(invalid)?)
    };
    let db = |e| errors::database(id, e);
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let mut tx = pool.begin().await.map_err(db)?;
    let p = scope.profile_id();
    // Recheck the current owner inside the transaction before returning any replay.
    let allowed = sqlx::query_scalar::<_, String>(
        "SELECT p.id FROM business_profiles p JOIN users u ON p.owner_user_id=u.id
 WHERE p.id=$1 AND u.id=$2 AND u.clerk_user_id=$3 FOR NO KEY UPDATE OF p FOR SHARE OF u",
    )
    .bind(p)
    .bind(scope.user_id())
    .bind(&session.sub)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?;
    if allowed.is_none() {
        return Err(errors::failure(
            id,
            StatusCode::FORBIDDEN,
            "FORBIDDEN",
            "Akses profil ditolak.",
        ));
    }
    let prior = sqlx::query_scalar::<_, Value>(
        "SELECT response_body FROM claim_api_request($1,$2,$3,$4,$5)",
    )
    .bind(p)
    .bind(&op)
    .bind(&key)
    .bind(target)
    .bind(&body)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db)?;
    if let Some(saved) = prior {
        tx.commit().await.map_err(db)?;
        return Ok(success(id, saved));
    }
    let result = match mutation {
        other @ (Mutation::Commerce
        | Mutation::Expense(_)
        | Mutation::Invoice(_)
        | Mutation::Inventory(_)) => {
            let outcome = match other {
                Mutation::Commerce => {
                    let entity = target.to_owned();
                    commerce::execute(&mut tx, &scope, resource, create, &entity, body).await
                }
                Mutation::Expense(e) => cash::record(&mut tx, p, e, "manual").await,
                Mutation::Invoice(cmd) => {
                    invoices::execute(&mut tx, p, target, resource, *cmd, "manual").await
                }
                Mutation::Inventory(cmd) => inventory::execute(&mut tx, &scope, target, cmd).await,
                Mutation::Catalog(_) => unreachable!(),
            }
            .map_err(write_error)?;
            sqlx::query(sql::AUDIT)
                .bind(p)
                .bind(scope.user_id())
                .bind(&op)
                .bind(outcome.kind)
                .bind(&outcome.entity)
                .bind(outcome.before)
                .bind(&outcome.data)
                .bind(id.to_string())
                .execute(&mut *tx)
                .await
                .map_err(db)?;
            outcome.data
        }
        Mutation::Catalog(change) => {
            let item = if create {
                Uuid::new_v4().to_string()
            } else {
                target.to_owned()
            };
            let before = if create {
                None
            } else {
                Some(snapshot(&mut tx, p, resource, &item).await.map_err(db)?)
            };
            if let Change::Partner(x) = &change {
                if !create && x.role.is_some() {
                    sqlx::query("SELECT id FROM partners WHERE profile_id=$1 AND id=$2 FOR UPDATE")
                        .bind(p)
                        .bind(&item)
                        .fetch_one(&mut *tx)
                        .await
                        .map_err(db)?;
                }
                if !create
                    && x.role.is_some()
                    && sqlx::query_scalar::<_, bool>(sql::ROLE_IN_USE)
                        .bind(p)
                        .bind(&item)
                        .bind(&x.role)
                        .fetch_one(&mut *tx)
                        .await
                        .map_err(db)?
                {
                    return Err(errors::failure(
                        id,
                        StatusCode::CONFLICT,
                        "IN_USE",
                        "Peran mitra masih digunakan dalam transaksi.",
                    ));
                }
            }
            let lines = match &change {
                Change::Menu(x) => x.recipe.as_deref(),
                Change::Recipe(lines, _) => Some(lines.as_slice()),
                _ => None,
            };
            if let Some(lines) = lines {
                let ids: Vec<_> = lines.iter().map(|l| l.ingredient_id.as_str()).collect();
                let active=sqlx::query_scalar::<_,bool>("SELECT is_active FROM ingredients WHERE profile_id=$1 AND id=ANY($2) ORDER BY id FOR SHARE").bind(p).bind(&ids).fetch_all(&mut *tx).await.map_err(db)?;
                if active.len() != ids.len() {
                    return Err(db(sqlx::Error::RowNotFound));
                }
                if active.contains(&false) {
                    return Err(invalid());
                }
            }
            apply(&mut tx, &scope, &item, change, create)
                .await
                .map_err(db)?;
            let after = snapshot(&mut tx, p, resource, &item).await.map_err(db)?;
            sqlx::query(sql::AUDIT)
                .bind(p)
                .bind(scope.user_id())
                .bind(&op)
                .bind(resource)
                .bind(&item)
                .bind(before)
                .bind(after)
                .bind(id.to_string())
                .execute(&mut *tx)
                .await
                .map_err(db)?;
            json!({"id":item})
        }
    };
    sqlx::query("SELECT complete_api_request($1,$2,$3,200,$4)")
        .bind(p)
        .bind(&op)
        .bind(&key)
        .bind(&result)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    Ok(success(id, result))
}

pub(super) async fn apply(
    c: &mut PgConnection,
    scope: &ResolvedProfile,
    id: &str,
    change: Change,
    create: bool,
) -> Result<(), sqlx::Error> {
    let p = scope.profile_id();
    let result = match change {
        Change::Profile(x) => {
            sqlx::query(sql::RENAME_PROFILE)
                .bind(p)
                .bind(x.name)
                .bind(x.address)
                .bind(x.business_phone)
                .bind(x.invoice_prefix)
                .bind(x.default_tax_enabled)
                .execute(&mut *c)
                .await?
        }
        Change::Partner(x) => {
            let sql = if create {
                sql::ADD_PARTNER
            } else {
                sql::UPDATE_PARTNER
            };
            sqlx::query(sql)
                .bind(p)
                .bind(id)
                .bind(x.name)
                .bind(x.role)
                .bind(x.phone)
                .bind(x.address)
                .bind(x.note)
                .bind(x.active)
                .bind(x.email)
                .execute(&mut *c)
                .await?
        }
        Change::Ingredient(x) if create => {
            let added = sqlx::query(sql::ADD_INGREDIENT)
                .bind(p)
                .bind(id)
                .bind(x.name)
                .bind(x.category)
                .bind(x.base_unit)
                .bind(x.stock_base.map(|n| n.to_string()))
                .bind(x.minimum_base.map(|n| n.to_string()))
                .bind(x.base_unit_price_rp.map(|n| n.to_string()))
                .bind(x.active)
                .execute(&mut *c)
                .await?;
            sqlx::query(sql::OPEN_STOCK)
                .bind(p)
                .bind(id)
                .execute(&mut *c)
                .await?;
            sqlx::query(sql::INITIAL_PRICE)
                .bind(p)
                .bind(id)
                .bind(scope.user_id())
                .execute(&mut *c)
                .await?;
            added
        }
        Change::Ingredient(x) => {
            sqlx::query(sql::UPDATE_INGREDIENT)
                .bind(p)
                .bind(id)
                .bind(x.name)
                .bind(x.category)
                .bind(x.minimum_base.map(|n| n.to_string()))
                .bind(x.active)
                .execute(&mut *c)
                .await?
        }
        Change::Menu(x) if create => {
            let added = sqlx::query(sql::ADD_MENU)
                .bind(p)
                .bind(id)
                .bind(x.name)
                .bind(x.selling_price_rp)
                .bind(x.packaging_cost_rp)
                .bind(x.active)
                .bind(x.direct_other_cost_rp)
                .execute(&mut *c)
                .await?;
            recipe(
                c,
                p,
                id,
                x.recipe.unwrap_or_default(),
                x.batch_portions.ok_or(sqlx::Error::RowNotFound)?,
            )
            .await?;
            added
        }
        Change::Menu(x) => {
            sqlx::query(sql::UPDATE_MENU)
                .bind(p)
                .bind(id)
                .bind(x.name)
                .bind(x.packaging_cost_rp)
                .bind(x.active)
                .bind(x.direct_other_cost_rp)
                .execute(&mut *c)
                .await?
        }
        Change::Recipe(lines, batch) => {
            sqlx::query(sql::TOUCH_MENU)
                .bind(p)
                .bind(id)
                .fetch_one(&mut *c)
                .await?;
            recipe(c, p, id, lines, batch).await?;
            return Ok(());
        }
    };
    if result.rows_affected() != 1 {
        return Err(sqlx::Error::RowNotFound);
    }
    Ok(())
}

// Replace only the selected menu's links. Components can be shared by other menus.
async fn recipe(
    c: &mut PgConnection,
    p: &str,
    menu: &str,
    lines: Vec<Line>,
    batch: Number,
) -> Result<(), sqlx::Error> {
    let old = sqlx::query_scalar::<_, String>(sql::UNLINK_RECIPE)
        .bind(p)
        .bind(menu)
        .fetch_all(&mut *c)
        .await?;
    sqlx::query(sql::CLEAN_RECIPE)
        .bind(p)
        .bind(old)
        .execute(&mut *c)
        .await?;
    let component = Uuid::new_v4().to_string();
    sqlx::query(sql::ADD_COMPONENT)
        .bind(p)
        .bind(&component)
        .bind(menu)
        .bind(batch.to_string())
        .execute(&mut *c)
        .await?;
    for line in lines {
        sqlx::query(sql::ADD_LINE)
            .bind(p)
            .bind(line.ingredient_id)
            .bind(&component)
            .bind(line.qty_base.to_string())
            .fetch_one(&mut *c)
            .await?;
    }

    sqlx::query(sql::LINK_RECIPE)
        .bind(p)
        .bind(menu)
        .bind(component)
        .execute(c)
        .await?;
    Ok(())
}

// Explicit audit projections exclude personal contact details and free-form notes.
async fn snapshot(
    c: &mut PgConnection,
    p: &str,
    resource: &str,
    id: &str,
) -> Result<Value, sqlx::Error> {
    let query=match resource {
 "profile"=>"SELECT jsonb_build_object('id',id,'name',name,'default_tax_enabled',default_tax_enabled,'invoice_prefix',invoice_prefix,'updated_at',updated_at) FROM business_profiles WHERE id=$1 AND id=$2",
 "partners"=>"SELECT jsonb_build_object('name',name,'role',role,'active',is_active,'updated_at',updated_at) FROM partners WHERE profile_id=$1 AND id=$2",
 "ingredients"=>"SELECT jsonb_build_object('name',name,'price_version',price_version,'base_price_version',base_price_version,'stock_base',stock_base,'minimum_base',minimum_base,'base_unit',base_unit,'base_unit_price_rp',base_unit_price_rp,'active',is_active,'category',category) FROM ingredients WHERE profile_id=$1 AND id=$2",
 "menus"|"menus/recipe"=>sql::MENU_SNAPSHOT,
 _=>return Err(sqlx::Error::RowNotFound)
 };
    sqlx::query_scalar(query)
        .bind(p)
        .bind(id)
        .fetch_one(c)
        .await
}
