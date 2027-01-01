use super::{
    input::{self, Change, Line},
    inventory, sql, success, ResolvedProfile,
};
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
    let Json(body) = body.map_err(|_| invalid())?;
    let resource = path.as_str().strip_prefix("/api/v1/").ok_or_else(invalid)?;
    let create = method == Method::POST;
    let target = if resource == inventory::APPROVAL {
        params.as_ref().map(|v| v.0.as_str()).ok_or_else(invalid)?
    } else if create || resource == "profile" {
        scope.profile_id()
    } else {
        body["id"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(invalid)?
    };
    let op = format!("{method} {resource}");
    let db = |e: sqlx::Error| match e.as_database_error().and_then(|x| x.code()).as_deref() {
        Some("P0409") => errors::failure(
            id,
            StatusCode::CONFLICT,
            "DUPLICATE_REQUEST",
            "Kunci sudah dipakai untuk permintaan berbeda.",
        ),
        Some("23505" | "23503" | "23514" | "22003" | "22P05" | "22P02" | "22007" | "22008") => {
            invalid()
        }
        _ if matches!(e, sqlx::Error::RowNotFound) => errors::failure(
            id,
            StatusCode::NOT_FOUND,
            "NOT_FOUND",
            "Data tidak ditemukan.",
        ),
        _ => errors::failure(
            id,
            StatusCode::SERVICE_UNAVAILABLE,
            "DATA_UNAVAILABLE",
            "Transaksi tidak dapat diproses.",
        ),
    };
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
    let result = if matches!(resource, inventory::APPROVAL | "purchases") {
        let outcome = if resource == inventory::APPROVAL {
            inventory::approve(&mut tx, &scope, target, &body).await
        } else {
            inventory::purchase(&mut tx, &scope, &body).await
        }
        .map_err(|e| match e {
            inventory::Error::Sql(err) => db(err),
            inventory::Error::Rejected(status, code, message) => {
                errors::failure(id, status, code, message)
            }
        })?;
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
    } else {
        let change = input::parse(resource, create, body.clone()).ok_or_else(invalid)?;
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

async fn apply(
    c: &mut PgConnection,
    scope: &ResolvedProfile,
    id: &str,
    change: Change,
    create: bool,
) -> Result<(), sqlx::Error> {
    let p = scope.profile_id();
    let result = match change {
        Change::Profile(name) => {
            sqlx::query(sql::RENAME_PROFILE)
                .bind(p)
                .bind(name)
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
    let component = Uuid::new_v4().to_string();
    sqlx::query(sql::ADD_COMPONENT)
        .bind(p)
        .bind(&component)
        .bind(format!("Resep {component}"))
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
    sqlx::query(sql::UNLINK_RECIPE)
        .bind(p)
        .bind(menu)
        .execute(&mut *c)
        .await?;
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
 "profile"=>"SELECT jsonb_build_object('id',id,'updated_at',updated_at) FROM business_profiles WHERE id=$1 AND id=$2",
 "partners"=>"SELECT jsonb_build_object('role',role,'active',is_active,'updated_at',updated_at) FROM partners WHERE profile_id=$1 AND id=$2",
 "ingredients"=>"SELECT jsonb_build_object('stock_base',stock_base,'minimum_base',minimum_base,'base_unit',base_unit,'base_unit_price_rp',base_unit_price_rp,'active',is_active,'category',category) FROM ingredients WHERE profile_id=$1 AND id=$2",
 "menus"|"menus/recipe"=>sql::MENU_SNAPSHOT,
 _=>return Err(sqlx::Error::RowNotFound)
 };
    sqlx::query_scalar(query)
        .bind(p)
        .bind(id)
        .fetch_one(c)
        .await
}
