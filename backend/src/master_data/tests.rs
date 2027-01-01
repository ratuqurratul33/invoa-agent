use super::*;
use axum::{body::Body, http::Request};
use sqlx::Connection;
use tower::ServiceExt;

#[tokio::test]
async fn reject_untrusted_profile_and_invalid_filters() {
    let app = router()
        .with_state(AppState {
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
            req.extensions_mut().insert(ResolvedProfile("a".into()));
        }
        assert_eq!(app.clone().oneshot(req).await.unwrap().status(), expected);
    }
}

#[tokio::test]
#[ignore = "Requires an isolated local PostgreSQL instance via INVOA_TEST_PG_PORT"]
async fn postgres_catalogs() -> Result<(), sqlx::Error> {
    let port = std::env::var("INVOA_TEST_PG_PORT")
        .unwrap()
        .parse::<u16>()
        .unwrap();
    let mut db =
        sqlx::PgConnection::connect(&format!("postgres://invoa_test@127.0.0.1:{port}/postgres"))
            .await?;
    let mut tx = db.begin().await?;
    sqlx::raw_sql("CREATE SCHEMA catalog_test; SET LOCAL search_path TO catalog_test;")
        .execute(&mut *tx)
        .await?;
    sqlx::raw_sql(include_str!(
        "../../../modules/data-hpp/migrations/0001_initial_schema.sql"
    ))
    .execute(&mut *tx)
    .await?;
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
    let a = ResolvedProfile("a".into());
    let b = ResolvedProfile("b".into());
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
        json!([{"ingredient_id":"i","qty_base":6.0}])
    );
    tx.rollback().await
}
