use super::*;
use axum::{body::Body, http::Request};
use sqlx::PgPool;
use tower::ServiceExt;

#[tokio::test]
async fn reject_untrusted_profile_and_invalid_filters() {
    let app = router()
        .with_state(AppState {
            imports: None,
            pool: None,
            verifier: None,
        })
        .layer(Extension(Uuid::new_v4()));
    for (uri, resolved, expected) in [
        ("/api/v1/partners?profile_id=b", false, 503),
        ("/api/v1/partners?profile_id=b", true, 400),
        ("/api/v1/partners?role=admin", true, 400),
        ("/api/v1/partners?role=customer&role=supplier", true, 400),
        ("/api/v1/menus?role=customer", true, 400),
        ("/api/v1/partners?role=supplier", true, 503),
    ] {
        let mut req = Request::builder()
            .uri(uri)
            .header("x-profile-id", "b")
            .body(Body::empty())
            .unwrap();
        if resolved {
            req.extensions_mut()
                .insert(ResolvedProfile::from_lookup("u", "a").unwrap());
        }
        assert_eq!(app.clone().oneshot(req).await.unwrap().status(), expected);
    }
}

#[tokio::test]
#[ignore = "Requires an isolated local PostgreSQL instance via TEST_DB"]
async fn postgres_catalogs() -> Result<(), sqlx::Error> {
    let (admin, name, pool) = database().await?;
    let mut tx = pool.begin().await?;
    sqlx::raw_sql(r#"
 INSERT INTO users(id,email,password_hash,display_name) VALUES ('u','test@example.invalid','test','Test');
 INSERT INTO business_profiles(id,owner_user_id,name) VALUES ('a','u','A'),('b','u','B');
 INSERT INTO partners(id,profile_id,name,role) VALUES ('1','a','A','both'),('2','a','B','supplier'),('3','b','C','customer');
 INSERT INTO cash_accounts(id,profile_id,name,account_type) VALUES ('c','a','C','ewallet');
 INSERT INTO ingredients(id,profile_id,name,category,base_unit,base_unit_price_rp,latest_purchase_price_rp) VALUES ('i','a','I','Bahan','g',0.1234,1);
 INSERT INTO menu_items(id,profile_id,name,selling_price_rp) VALUES ('m','a','M',100);
 INSERT INTO recipe_components(id,profile_id,name,batch_portions) VALUES ('r','a','R',4),('s','a','S',2);
 INSERT INTO recipe_lines(id,profile_id,recipe_component_id,ingredient_id,qty_base) VALUES ('l','a','r','i',10),('k','a','s','i',2);
 INSERT INTO menu_compositions(id,profile_id,menu_item_id,recipe_component_id,portions_per_menu) VALUES ('x','a','m','r',2),('y','a','m','s',1);
 "#).execute(&mut *tx).await?;
    let a = ResolvedProfile::from_lookup("u", "a").unwrap();
    let b = ResolvedProfile::from_lookup("u", "b").unwrap();
    for catalog in [Catalog::Cash, Catalog::Ingredients, Catalog::Menus] {
        assert!(repository::list(&mut tx, &b, catalog, None)
            .await?
            .is_empty());
    }
    let customers = repository::list(&mut tx, &a, Catalog::Partners, Some("customer")).await?;
    assert_eq!(customers.len(), 1);
    assert_eq!(customers[0]["role"], "both");
    assert_eq!(
        repository::list(&mut tx, &a, Catalog::Partners, Some("supplier"))
            .await?
            .len(),
        2
    );
    assert_eq!(
        repository::list(&mut tx, &a, Catalog::Cash, None).await?[0]["type"],
        "ewallet"
    );
    assert_eq!(
        repository::list(&mut tx, &a, Catalog::Ingredients, None).await?[0]["base_unit_price_rp"],
        0.1234
    );
    let menu = repository::list(&mut tx, &a, Catalog::Menus, None).await?;
    assert_eq!(
        menu[0]["recipe"],
        json!([{"ingredient_id":"i","qty_base":6}])
    );
    sqlx::query("UPDATE recipe_components SET batch_portions=3 WHERE id='s'")
        .execute(&mut *tx)
        .await?;
    let menu = repository::list(&mut tx, &a, Catalog::Menus, None).await?;
    assert_eq!(menu[0]["recipe"][0]["qty_base"], 5.667);
    tx.rollback().await?;
    cleanup(admin, name, pool).await
}

#[test]
fn validate_mutations_before_persisting() {
    for (path, create, payload) in [
        ("partners", true, json!({"name":"X","role":"admin"})),
        (
            "partners",
            true,
            json!({"name":"X","role":"both","email":"bad email"}),
        ),
        (
            "partners",
            false,
            json!({"id":"a","profile_id":"b","active":true}),
        ),
        ("ingredients", false, json!({"id":"a","stock_base":5})),
        (
            "ingredients",
            false,
            json!({"id":"a","minimum_base":0.1234}),
        ),
        ("ingredients", false, json!({"id":"a","minimum_base":-1})),
        ("menus", false, json!({"id":"a","selling_price_rp":1000})),
        ("menus", false, json!({"active":false})),
        (
            "menus/recipe",
            false,
            json!({"id":"m","batch_portions":1,"recipe":[{"ingredient_id":"a","qty_base":1},{"ingredient_id":"a","qty_base":2}]}),
        ),
        (
            "menus/recipe",
            false,
            json!({"id":"m","batch_portions":0,"recipe":[]}),
        ),
        ("profile", false, json!({"name":"   "})),
    ] {
        assert!(input::parse(path, create, payload).is_none(), "{path}");
    }
}

#[test]
fn accepts_supported_catalog_fields() {
    for (path, create, payload) in [
        ("partners", true, json!({"name":"Toko","role":"both"})),
        ("partners", false, json!({"id":"a","active":false})),
        (
            "ingredients",
            true,
            json!({"name":"Kopi","category":"Bahan","base_unit":"g","minimum_base":0,"stock_base":1.001,"base_unit_price_rp":0.0001}),
        ),
        (
            "menus",
            true,
            json!({"name":"Kopi","batch_portions":1,"selling_price_rp":10000}),
        ),
        (
            "menus/recipe",
            false,
            json!({"id":"m","batch_portions":2,"recipe":[{"ingredient_id":"x","qty_base":1.5}]}),
        ),
    ] {
        assert!(input::parse(path, create, payload).is_some(), "{path}");
    }
}

pub(super) fn test_options() -> sqlx::postgres::PgConnectOptions {
    let url = std::env::var("TEST_DB").unwrap_or_else(|_| {
        let port = std::env::var("INVOA_TEST_PG_PORT")
            .unwrap()
            .parse::<u16>()
            .unwrap();
        format!("postgres://invoa_test@127.0.0.1:{port}/postgres")
    });
    let options: sqlx::postgres::PgConnectOptions = url.parse().unwrap();
    assert!(
        matches!(options.get_host(), "127.0.0.1" | "localhost" | "::1"),
        "Only disposable local PostgreSQL is supported"
    );
    options
}
pub(super) async fn migrate(conn: &mut sqlx::PgConnection) -> Result<(), sqlx::Error> {
    let mut files: Vec<_> = std::fs::read_dir(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../modules/data-hpp/migrations"
    ))
    .unwrap()
    .map(|e| e.unwrap().path())
    .filter(|p| p.extension().is_some_and(|x| x == "sql"))
    .collect();
    files.sort();
    for path in files {
        sqlx::raw_sql(&std::fs::read_to_string(path).unwrap())
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}
#[test]
fn reject_unsafe_input_and_excess_precision() {
    for mut value in [
        json!({"id":"a\u{0}"}),
        json!({"recipe":[{"ingredient_id":"x\u{202e}"}]}),
        json!({"phone":"1\t2"}),
    ] {
        assert!(!input::normalize(&mut value));
    }
    assert!(input::parse(
        "partners",
        true,
        json!({"name":"a".repeat(121),"role":"both"})
    )
    .is_none());
    let body = serde_json::from_str(r#"{"id":"a","minimum_base":1.00000000000000001}"#).unwrap();
    assert!(input::parse("ingredients", false, body).is_none());
}

pub(crate) async fn database() -> Result<(PgPool, String, PgPool), sqlx::Error> {
    let options = test_options();
    let admin = sqlx::PgPool::connect_with(options.clone()).await?;
    let name = format!("invoa_http_{}", Uuid::new_v4().simple());
    sqlx::query(&format!("CREATE DATABASE {name}"))
        .execute(&admin)
        .await?;
    let pool = sqlx::PgPool::connect_with(options.database(&name)).await?;
    {
        let mut conn = pool.acquire().await?;
        migrate(&mut conn).await?;
    }
    Ok((admin, name, pool))
}
pub(crate) async fn cleanup(admin: PgPool, name: String, pool: PgPool) -> Result<(), sqlx::Error> {
    pool.close().await;
    sqlx::query(&format!("DROP DATABASE {name}"))
        .execute(&admin)
        .await?;
    Ok(())
}
