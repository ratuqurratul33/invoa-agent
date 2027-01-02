use super::*;
use axum::{
    body::{to_bytes, Body},
    http::Request,
};
use invoa_agent_security::auth::Verifier;
use jsonwebtoken::{encode, Algorithm, EncodingKey, Header};
use rsa::{
    pkcs8::{EncodePrivateKey, EncodePublicKey, LineEnding},
    PrivateKey,
};
use tower::ServiceExt;

const ORIGIN: &str = "https://invoa.test";
const ISSUER: &str = "https://clerk.invoa.test";

struct Client {
    app: Router,
    token: String,
}
impl Client {
    async fn call(&self, method: &str, path: &str, key: &str, body: Value, status: u16) -> Value {
        let mut req = Request::builder()
            .uri(if path.starts_with("/api/agent/") {
                path.to_owned()
            } else {
                format!("/api/v1/{path}")
            })
            .method(method)
            .header("authorization", format!("Bearer {}", self.token))
            .header("content-type", "application/json")
            .header("x-profile-id", "b");
        if !key.is_empty() {
            req = req.header("idempotency-key", key);
        }
        let response = self
            .app
            .clone()
            .oneshot(req.body(Body::from(body.to_string())).unwrap())
            .await
            .unwrap();
        let actual = response.status();
        let request = response.headers()["x-request-id"]
            .to_str()
            .unwrap()
            .to_owned();
        let data: Value =
            serde_json::from_slice(&to_bytes(response.into_body(), 100000).await.unwrap()).unwrap();
        assert_eq!(actual.as_u16(), status, "{method} {path} {data}");
        assert_eq!(data["request_id"], request);
        data
    }
}

#[tokio::test]
#[ignore = "Requires disposable PostgreSQL via TEST_DB"]
async fn authenticated_writes_and_replay() -> Result<(), sqlx::Error> {
    let (admin, name, pool) = tests::database().await?;
    sqlx::raw_sql(
        "INSERT INTO users(id,email,display_name,clerk_user_id) VALUES
 ('u','a@example.invalid','A','user_a'),('v','b@example.invalid','B','user_b');
 INSERT INTO business_profiles(id,name,owner_user_id) VALUES ('a','A','u'),('b','B','v');",
    )
    .execute(&pool)
    .await?;
    let private = PrivateKey::new(&mut rand::rng(), 2048).unwrap();
    let public = private
        .to_public_key()
        .to_public_key_pem(LineEnding::LF)
        .unwrap();
    let signing =
        EncodingKey::from_rsa_pem(private.to_pkcs8_pem(LineEnding::LF).unwrap().as_bytes())
            .unwrap();
    let verifier = Verifier::new(ISSUER, ORIGIN, &public).unwrap();
    let app = crate::routes::limited_router(
        vec![ORIGIN.parse().unwrap()],
        AppState {
            imports: Some(crate::imports::test_adapters(&name)),
            pool: Some(pool.clone()),
            verifier: Some(verifier.clone()),
        },
        crate::middleware::Limits::new([500; 5]),
    );
    let client = |sub: &str| {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs();
        let token=encode(&Header::new(Algorithm::RS256),&json!({"iss":ISSUER,"sub":sub,"sid":"sess_a","azp":ORIGIN,"nbf":now-60,"exp":now+300,"profile_id":"b"}),&signing).unwrap();
        Client {
            app: app.clone(),
            token,
        }
    };
    let a = client("user_a");
    let isolated = Client {
        token: a.token.clone(),
        app: crate::routes::limited_router(
            vec![],
            AppState {
                pool: Some(pool.clone()),
                verifier: Some(verifier),
                imports: None,
            },
            crate::middleware::Limits::new([1; 5]),
        ),
    };
    isolated.call("GET", "session", "", Value::Null, 200).await;
    assert_eq!(
        isolated.call("GET", "profile", "", Value::Null, 429).await["errors"][0]["code"],
        "RATE_LIMITED"
    );
    drop(isolated);
    // The matrix is also an executable route manifest. This checks method and auth, not business results.
    let mut count = 0;
    for line in include_str!("../../../docs/requirements/endpoint-matrix.md")
        .lines()
        .filter(|l| l.starts_with("| ") && l.contains("`/"))
    {
        let cells: Vec<_> = line.split('|').map(str::trim).collect();
        let url = cells[3].trim_matches('`').replace("{id}", "probe");
        for method in cells[2].split('/') {
            let req = Request::builder()
                .method(method)
                .uri(&url)
                .body(Body::empty())
                .unwrap();
            let res = app.clone().oneshot(req).await.unwrap();
            assert_eq!(
                res.status().as_u16(),
                if url == "/health" { 200 } else { 401 },
                "{method} {url}"
            );
            count += 1;
        }
    }
    assert!(count >= 50);
    let b = client("user_b");
    for (issuer, expires) in [(ISSUER, 2000), ("https://wrong.invalid", 4102444800u64)] {
        let token=encode(&Header::new(Algorithm::RS256),&json!({"iss":issuer,"sub":"user_a","sid":"sess_a","azp":ORIGIN,"nbf":1000,"exp":expires}),&signing).unwrap();
        let invalid = Client {
            app: app.clone(),
            token,
        };
        invalid.call("GET", "session", "", Value::Null, 401).await;
    }
    let agent = "/api/agent/drafts";
    let request = json!({"prompt":"beli gula","source":"AI"});
    a.call("POST", agent, "", request.clone(), 400).await;
    a.call(
        "POST",
        agent,
        "pii",
        json!({"prompt":"email a@example.com"}),
        400,
    )
    .await;
    let offline = a.call("POST", agent, "offline", request, 503).await;
    assert_eq!(offline["errors"][0]["code"], "AI_UNAVAILABLE");
    sqlx::query("INSERT INTO agent_plans(id,profile_id,action,summary,payload_json,impact_json,status,expires_at) VALUES('a_only','a','prepare_expense_draft','Uji','{}','{}','awaiting_approval',now()+interval '15 minutes')").execute(&pool).await?;
    b.call(
        "POST",
        "/api/agent/drafts/a_only/approve",
        "foreign",
        json!({"expected_version":1}),
        404,
    )
    .await;
    client("user_missing")
        .call("GET", "session", "", Value::Null, 403)
        .await;
    assert_eq!(
        a.call("GET", "session", "", Value::Null, 200).await["data"]["profile_id"],
        "a"
    );
    a.call("PATCH", "profile", "", json!({"name":"Shop"}), 400)
        .await;
    a.call("PATCH", "profile", "profile", json!({"name":"Shop"}), 200)
        .await;
    assert_eq!(
        a.call("GET", "profile", "", Value::Null, 200).await["data"]["name"],
        "Shop"
    );
    a.call("PATCH","profile","settings",json!({"address":"Bogor","business_phone":"123","default_tax_enabled":true,"invoice_prefix":"AB"}),200).await;
    let details = a.call("GET", "profile", "", Value::Null, 200).await;
    assert_eq!(details["data"]["invoice_prefix"], "AB");
    assert_eq!(details["data"]["default_tax_enabled"], true);
    a.call(
        "PATCH",
        "profile",
        "settings",
        json!({"invoice_prefix":"bad prefix"}),
        400,
    )
    .await;
    a.call(
        "PATCH",
        "profile",
        "large",
        json!({"name":"x".repeat(262144)}),
        413,
    )
    .await;
    let partner = json!({"name":"Toko","role":"both"});
    let (x, y) = tokio::join!(
        a.call("POST", "partners", "k", partner.clone(), 200),
        a.call("POST", "partners", "k", partner.clone(), 200)
    );
    assert_eq!(x["data"], y["data"]);
    assert_ne!(x["request_id"], y["request_id"]);
    a.call(
        "POST",
        "partners",
        "k",
        json!({"name":" Toko ","role":"both"}),
        200,
    )
    .await;
    a.call("POST", "partners", "k", json!({"role":"bad"}), 400)
        .await;
    let id = &x["data"]["id"];
    assert_eq!(
        a.call("GET", "partners?role=customer", "", Value::Null, 200)
            .await["data"]["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert_ne!(
        b.call("POST", "partners", "k", partner.clone(), 200).await["data"]["id"],
        *id
    );
    assert_eq!(
        a.call(
            "POST",
            "partners",
            "k",
            json!({"name":"Changed","role":"customer"}),
            409
        )
        .await["errors"][0]["code"],
        "DUPLICATE_REQUEST"
    );
    a.call(
        "PATCH",
        "partners",
        "k",
        json!({"id":id,"active":false}),
        200,
    )
    .await;
    b.call(
        "PATCH",
        "partners",
        "k",
        json!({"id":id,"active":false}),
        404,
    )
    .await;
    a.call(
        "POST",
        "partners",
        "bad",
        json!({"name":"A","role":"supplier","profile_id":"b"}),
        400,
    )
    .await;
    a.call(
        "PATCH",
        "partners",
        "email",
        json!({"id":id,"email":"a@example.invalid"}),
        200,
    )
    .await;
    assert_eq!(
        a.call("GET", "partners", "", Value::Null, 200).await["data"]["items"][0]["email"],
        "a@example.invalid"
    );
    a.call("GET", "ingredients/%00/price-history", "", Value::Null, 400)
        .await;
    sqlx::query("INSERT INTO cash_accounts(id,profile_id,name) VALUES ('cash','a','Kas')")
        .execute(&pool)
        .await?;
    sqlx::query("INSERT INTO purchases(id,profile_id,supplier_id,cash_account_id,purchase_date,total_rp) VALUES ('p','a',$1,'cash',current_date,100)").bind(id.as_str().unwrap()).execute(&pool).await?;
    let blocked = a
        .call(
            "PATCH",
            "partners",
            "role",
            json!({"id":id,"role":"customer"}),
            409,
        )
        .await;
    assert_eq!(blocked["errors"][0]["code"], "IN_USE");
    let ing = json!({"name":"Gula","category":"Bahan","base_unit":"g","stock_base":100,"minimum_base":0,"base_unit_price_rp":1.2345});
    let ingredient = a.call("POST", "ingredients", "i", ing.clone(), 200).await["data"]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    a.call("POST", "ingredients", "i", ing.clone(), 200).await;
    let mut dupe = ing;
    dupe["name"] = json!(" gula ");
    a.call("POST", "ingredients", "duplicate", dupe, 409).await;
    a.call(
        "PATCH",
        "ingredients",
        "i",
        json!({"id":ingredient,"minimum_base":3.5}),
        200,
    )
    .await;
    let path = format!("ingredients/{ingredient}/price-history");
    assert_eq!(
        a.call("GET", &path, "", Value::Null, 200).await["data"]["items"][0]["unit_price_rp"],
        1.2345
    );
    b.call("GET", &path, "", Value::Null, 404).await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM stock_movements")
            .fetch_one(&pool)
            .await?,
        1
    );
    let menu =
        json!({"name":"Kue","batch_portions":5,"selling_price_rp":3000,"packaging_cost_rp":100});
    let mid = a.call("POST", "menus", "m", menu.clone(), 200).await["data"]["id"].clone();
    let recipe = json!([{"ingredient_id":ingredient,"qty_base":2.5}]);
    a.call(
        "PATCH",
        "menus/recipe",
        "r",
        json!({"id":mid,"batch_portions":5,"recipe":recipe}),
        200,
    )
    .await;
    a.call(
        "PATCH",
        "menus/recipe",
        "empty",
        json!({"id":mid,"batch_portions":5,"recipe":[]}),
        400,
    )
    .await;
    a.call(
        "PATCH",
        "ingredients",
        "off",
        json!({"id":ingredient,"active":false}),
        200,
    )
    .await;
    let replace = json!({"id":mid,"batch_portions":5,"recipe":recipe});
    a.call("PATCH", "menus/recipe", "retry", replace.clone(), 400)
        .await;
    a.call(
        "PATCH",
        "ingredients",
        "on",
        json!({"id":ingredient,"active":true}),
        200,
    )
    .await;
    a.call("PATCH", "menus/recipe", "retry", replace, 200).await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM recipe_components")
            .fetch_one(&pool)
            .await?,
        1
    );
    inventory_flow(&pool, &a, &b, mid.as_str().unwrap(), &ingredient).await?;
    invoice_flow(&pool, &a, &b, mid.as_str().unwrap()).await?;
    commerce_flow(&pool, &a, &b, mid.as_str().unwrap()).await?;
    let expense = json!({"title":"Listrik","amount_rp":100,"cash_account_id":"kas","source":"MANUAL","date":"2026-12-12"});
    b.call("POST", "expenses", "exp", expense.clone(), 404)
        .await;
    b.call("GET", "cash-accounts/kas/movements", "", Value::Null, 404)
        .await;
    let balance = || {
        sqlx::query_scalar::<_, i64>("SELECT balance_rp FROM cash_accounts WHERE id='kas'")
            .fetch_one(&pool)
    };
    let before = balance().await?;
    let (one, two) = tokio::join!(
        a.call("POST", "expenses", "exp", expense.clone(), 200),
        a.call("POST", "expenses", "exp", expense.clone(), 200)
    );
    assert_eq!(one["data"], two["data"]);
    let mut bad = expense.clone();
    bad["amount_rp"] = json!(before + 1);
    a.call("POST", "expenses", "exp", bad.clone(), 409).await;
    a.call("POST", "expenses", "too-much", bad, 409).await;
    assert_eq!(balance().await?, before - 100);
    let items = a.call("GET", "expenses", "", Value::Null, 200).await;
    let records = items["data"]["items"].as_array().unwrap();
    assert!(records.contains(&one["data"]));
    assert!(records.iter().any(|i| i["kind"] == "purchase"));
    assert_eq!(
        b.call("GET", "expenses", "", Value::Null, 200).await["data"]["items"],
        json!([])
    );
    let ledger = a
        .call("GET", "cash-accounts/kas/movements", "", Value::Null, 200)
        .await;
    assert_eq!(
        ledger["data"]["items"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|m| m["ref_id"] == one["data"]["id"] && m["direction"] == "out")
            .count(),
        1
    );
    a.call("PATCH", "menus", "m", json!({"id":mid,"active":false}), 200)
        .await;
    let catalog = a.call("GET", "menus", "", Value::Null, 200).await;
    assert_eq!(catalog["data"]["items"][0]["recipe"], recipe);
    assert_eq!(
        catalog["data"]["items"][0]["batch_portions"]
            .as_f64()
            .unwrap(),
        5.0
    );
    let mut invalid = menu.clone();
    invalid["recipe"] = recipe;
    b.call("POST", "menus", "m", invalid, 404).await;
    assert_eq!(
        b.call("GET", "menus", "", Value::Null, 200).await["data"]["items"],
        json!([])
    );
    b.call("POST", "menus", "m", menu, 200).await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM audit_logs WHERE action='POST partners' AND profile_id='a'"
        )
        .fetch_one(&pool)
        .await?,
        1
    );
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM audit_logs WHERE action='POST menus' AND profile_id='b'"
        )
        .fetch_one(&pool)
        .await?,
        1
    );
    reports_flow(&pool, &a, &b).await?;
    imports_tests::flow(&pool, &a, &b).await?;
    business_flow(&pool, &b).await?;
    assert_eq!(
        a.call("GET", "search?q=tepung", "", Value::Null, 200).await["data"]["items"],
        json!([])
    );
    sqlx::query("UPDATE users SET clerk_user_id='user_new' WHERE id='u'")
        .execute(&pool)
        .await?;
    a.call("POST", "partners", "k", partner, 403).await;
    // Release the router's import adapters before dropping the disposable DB.
    drop((a, b, app));
    tests::cleanup(admin, name, pool).await
}

async fn inventory_flow(
    pool: &sqlx::PgPool,
    a: &Client,
    b: &Client,
    menu: &str,
    ingredient: &str,
) -> Result<(), sqlx::Error> {
    sqlx::raw_sql("INSERT INTO cash_accounts(id,profile_id,name,balance_rp) VALUES ('kas','a','Kas Inventory',5000);
 INSERT INTO ingredients(id,profile_id,name,base_unit,category,base_unit_price_rp,latest_purchase_price_rp)
 VALUES ('z','a','Garam','g','Bahan',2,2),('zz','b','Asing','g','Bahan',2,2);").execute(pool).await?;
    let path = format!("menus/{menu}");
    let approve = format!("{path}/hpp-approval");
    b.call("GET", &path, "", Value::Null, 404).await;
    a.call(
        "GET",
        &format!("{path}?target_food_cost_pct=0"),
        "",
        Value::Null,
        400,
    )
    .await;
    let line = json!({"ingredient_id":ingredient,"qty_base":10,"total_price_rp":1000});
    let purchase = json!({"cash_account_id":"kas","date":"2026-10-01","items":[line,{"ingredient_id":"z","qty_base":5,"total_price_rp":100}]});
    let mut bad_date = purchase.clone();
    bad_date["date"] = json!("2026-02-30");
    a.call("POST", "purchases", "p", bad_date, 400).await;
    let scope = ResolvedProfile::from_lookup("u", "a").unwrap();
    for source in ["ai", "ocr"] {
        let mut tx = pool.begin().await?;
        let req = inventory::parse_purchase(&purchase).unwrap();
        let recorded = inventory::record_purchase(&mut tx, &scope, req, source)
            .await
            .unwrap();
        let channel:String=sqlx::query_scalar("SELECT source_channel FROM cash_movements WHERE profile_id='a' AND source_type='purchase' AND source_id=$1").bind(recorded.entity).fetch_one(&mut *tx).await?;
        assert_eq!(channel, source);
        tx.rollback().await?;
    }
    let mut bad = purchase.clone();
    bad["items"][1]["ingredient_id"] = json!("zz");
    a.call("POST", "purchases", "p", bad, 404).await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM purchases WHERE cash_account_id='kas'")
            .fetch_one(pool)
            .await?,
        0
    );
    let (one, two) = tokio::join!(
        a.call("POST", "purchases", "p", purchase.clone(), 200),
        a.call("POST", "purchases", "p", purchase.clone(), 200)
    );
    assert_eq!(one["data"], two["data"]);
    assert_eq!(one["data"]["balance_rp"], 3900);
    assert_eq!(one["data"]["items"][0]["stock_base"], 110.0);
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM stock_movements WHERE source_type='purchase'"
        )
        .fetch_one(pool)
        .await?,
        2
    );
    let mut large = purchase.clone();
    large["items"][0]["total_price_rp"] = json!(10000);
    assert_eq!(
        a.call("POST", "purchases", "big", large, 409).await["errors"][0]["code"],
        "INSUFFICIENT_CASH"
    );
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM cash_movements WHERE cash_account_id='kas' AND source_channel='manual'")
            .fetch_one(pool)
            .await?,
        1
    );
    let report = a.call("GET", &path, "", Value::Null, 200).await;
    let data = &report["data"];
    assert_eq!(data["price_recommendations"]["target_food_cost_pct"], 40.0);
    assert_eq!(data["ingredients"][0]["price_version"], 2);
    assert_eq!(
        data["active"]["ingredient_breakdown"][0]["used_unit_price_rp"],
        1.2345
    );
    assert_eq!(
        data["simulated"]["ingredient_breakdown"][0]["used_unit_price_rp"],
        100.0
    );
    let base =
        json!({"approval_type":"base_price","ingredient_id":ingredient,"expected_version":2});
    a.call("GET", "menus/%00", "", Value::Null, 400).await;
    a.call("POST", "menus/%00/hpp-approval", "bad", base.clone(), 400)
        .await;
    let mut forged = base.clone();
    forged["base_unit_price_rp"] = json!(1);
    a.call("POST", &approve, "bad", forged.clone(), 400).await;
    b.call("POST", &approve, "a", base.clone(), 404).await;
    let mut unrelated = base.clone();
    unrelated["ingredient_id"] = json!("z");
    a.call("POST", &approve, "bad", unrelated, 404).await;
    let approved = a.call("POST", &approve, "a", base.clone(), 200).await;
    assert_eq!(approved["data"]["price_version"], 3);
    a.call("POST", &approve, "a", forged, 400).await;
    assert_eq!(
        approved["data"],
        a.call("POST", &approve, "a", base.clone(), 200).await["data"]
    );
    assert_eq!(
        a.call("POST", &approve, "stale", base, 409).await["errors"][0]["code"],
        "STALE_DATA"
    );
    let selling =
        json!({"approval_type":"selling_price","selling_price_rp":4000,"expected_version":1});
    a.call("POST", &approve, "sale", selling.clone(), 200).await;
    a.call("POST", &approve, "old", selling, 409).await;
    let after = a
        .call(
            "GET",
            &format!("{path}?target_food_cost_pct=35"),
            "",
            Value::Null,
            200,
        )
        .await;
    assert_eq!(after["data"]["active"]["selling_price_rp"], 4000);
    assert_eq!(after["data"]["active"]["hpp_per_portion_rp"], 150);
    assert_eq!(
        after["data"]["price_recommendations"]["target_food_cost_pct"],
        35.0
    );
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM menu_price_histories")
            .fetch_one(pool)
            .await?,
        1
    );
    Ok(())
}

#[path = "../invoices/integration.rs"]
mod invoice_tests;
use invoice_tests::invoice_flow;

async fn reports_flow(pool: &sqlx::PgPool, a: &Client, b: &Client) -> Result<(), sqlx::Error> {
    let range = "start_date=2030-05-01&end_date=2030-05-01";
    let summary = format!("dashboard/summary?{range}");
    let get = |path: &'static str| a.call("GET", path, "", Value::Null, 400);
    get("dashboard/summary?start_date=2026-02-30").await;
    get("dashboard/summary?start_date=2026-01-02&end_date=2026-01-01").await;
    get("reports/cash-flow/export?format=xls").await;
    get("notifications?profile_id=b").await;
    let empty = b.call("GET", &summary, "", Value::Null, 200).await;
    assert_eq!(empty["data"]["received_revenue_rp"], 0);
    let d = a.call("GET", &summary, "", Value::Null, 200).await;
    assert_eq!(d["data"]["received_revenue_rp"], 500);
    assert_eq!(d["data"]["cash_flow"].as_array().unwrap().len(), 7);
    assert_eq!(d["data"]["cash_flow"][6]["cash_in_rp"], 500);
    sqlx::raw_sql("INSERT INTO cash_accounts(id,profile_id,name,opening_balance_rp,balance_rp,opening_balance_date)
 VALUES ('export','a','=test',1000,900,'2030-04-01');
 INSERT INTO cash_movements(id,profile_id,cash_account_id,direction,amount_rp,source_type,source_id,occurred_at,notes)
 VALUES ('open','a','export','in',1000,'opening_balance','export','2030-04-01T01:00Z',NULL),
 ('out','a','export','out',100,'adjustment','adj','2030-05-01T01:00Z',' +SUM(1)');
 UPDATE ingredients SET minimum_base=stock_base WHERE id='z';").execute(pool).await?;
    let alerts = a.call("GET", "notifications", "", Value::Null, 200).await;
    assert!(alerts["data"]["items"]
        .as_array()
        .unwrap()
        .iter()
        .any(|item| item["ref_id"] == "z"));
    let path = format!("reports/cash-flow?cash_account_id=export&{range}");
    b.call("GET", &path, "", Value::Null, 404).await;
    let v = a.call("GET", &path, "", Value::Null, 200).await;
    assert_eq!(v["data"]["opening_balance_rp"], 1000);
    assert_eq!(v["data"]["net_cash_flow_rp"], -100);
    assert_eq!(v["data"]["closing_balance_rp"], 900);
    let opened = a
        .call(
            "GET",
            "reports/cash-flow?cash_account_id=export&start_date=2030-03-01&end_date=2030-05-01",
            "",
            Value::Null,
            200,
        )
        .await;
    assert_eq!(opened["data"]["opening_balance_rp"], 0);
    assert_eq!(opened["data"]["new_account_balance_rp"], 1000);
    assert_eq!(opened["data"]["cash_in_rp"], 0);
    assert_eq!(opened["data"]["closing_balance_rp"], 900);
    for ext in ["csv", "pdf"] {
        let url = format!("reports/cash-flow/export?cash_account_id=export&{range}&format={ext}");
        b.call("GET", &url, "", Value::Null, 404).await;
        let req = Request::builder()
            .uri(format!("/api/v1/{url}"))
            .header("authorization", format!("Bearer {}", a.token))
            .body(Body::empty())
            .unwrap();
        let res = a.app.clone().oneshot(req).await.unwrap();
        assert_eq!(res.status(), 200);
        assert_eq!(res.headers()["cache-control"], "private, no-store");
        let body = to_bytes(res.into_body(), 2_000_000).await.unwrap();
        if ext == "csv" {
            let csv = std::str::from_utf8(&body).unwrap();
            assert!(csv.contains("'=test") && csv.contains("' +SUM(1)"));
        } else {
            assert!(body.starts_with(b"%PDF-"));
        }
    }
    Ok(())
}

async fn commerce_flow(
    pool: &sqlx::PgPool,
    a: &Client,
    b: &Client,
    menu: &str,
) -> Result<(), sqlx::Error> {
    let promo = json!({"name":"Promo","menu_id":menu,"discount_rp":100,"start_date":"2090-01-01","end_date":"2090-01-02"});
    b.call("POST", "campaigns", "foreign", promo.clone(), 404)
        .await;
    for (k, v) in [
        ("discount_rp", json!(99)),
        ("discount_rp", json!(99000)),
        ("end_date", json!("2089-02-29")),
        ("profile_id", json!("b")),
    ] {
        let mut bad = promo.clone();
        bad[k] = v;
        a.call("POST", "campaigns", "bad", bad, 400).await;
    }
    let race = |key: &str| {
        Request::builder()
            .uri("/api/v1/campaigns")
            .method("POST")
            .header("authorization", format!("Bearer {}", a.token))
            .header("content-type", "application/json")
            .header("idempotency-key", key)
            .body(Body::from(promo.to_string()))
            .unwrap()
    };
    let (x, y) = tokio::join!(
        a.app.clone().oneshot(race("offer1")),
        a.app.clone().oneshot(race("offer2"))
    );
    let x = x.unwrap().status().as_u16();
    let y = y.unwrap().status().as_u16();
    assert!(matches!((x, y), (200, 409) | (409, 200)));
    let won = if x == 200 { "offer1" } else { "offer2" };
    let data = a.call("POST", "campaigns", won, promo.clone(), 200).await;
    let id = &data["data"]["id"];
    let list = a.call("GET", "campaigns", "", Value::Null, 200).await;
    assert_eq!(list["data"]["items"][0]["status"], "scheduled");
    assert_eq!(list["data"]["items"].as_array().unwrap().len(), 1);
    assert_eq!(
        b.call("GET", "campaigns", "", Value::Null, 200).await["data"]["items"],
        json!([])
    );
    let patch = json!({"id":id,"active":false});
    b.call("PATCH", "campaigns", "foreign", patch.clone(), 404)
        .await;
    let mut edge = promo.clone();
    edge["start_date"] = json!("2090-01-02");
    assert_eq!(
        a.call("POST", "campaigns", "edge", edge.clone(), 409).await["errors"][0]["code"],
        "CAMPAIGN_OVERLAP"
    );
    a.call("PATCH", "campaigns", "disable", patch, 200).await;
    a.call("POST", "campaigns", "edge", edge, 200).await;
    a.call(
        "PATCH",
        "campaigns",
        "enable",
        json!({"id":id,"active":true}),
        409,
    )
    .await;
    a.call(
        "PATCH",
        "campaigns",
        "move",
        json!({"id":id,"active":true,"end_date":"2090-01-01"}),
        200,
    )
    .await;
    let totals = || {
        sqlx::query_scalar::<_, Value>(
            "SELECT jsonb_object_agg(id,total_rp) FROM invoices WHERE profile_id='a'",
        )
        .fetch_one(pool)
    };
    let old = totals().await?;
    for n in [json!(-1), json!(100.01), json!(1.001)] {
        a.call("PATCH", "settings/tax", "bad", json!({"tax_pct":n}), 400)
            .await;
    }
    a.call("PATCH", "settings", "wrong", json!({"theme":"dark"}), 400)
        .await;
    a.call(
        "PATCH",
        "settings",
        "both",
        json!({"name":"Kedai A","tax_enabled":true,"tax_pct":11.25}),
        200,
    )
    .await;
    assert_eq!(
        a.call("GET", "settings", "", Value::Null, 200).await["data"]["name"],
        "Kedai A"
    );
    assert_eq!(
        a.call("GET", "settings/tax", "", Value::Null, 200).await["data"]["tax_pct"],
        11.25
    );
    assert_eq!(
        b.call("GET", "settings/tax", "", Value::Null, 200).await["data"]["tax_enabled"],
        false
    );
    assert_eq!(totals().await?, old);
    let version: i32 = sqlx::query_scalar("SELECT price_version FROM menu_items WHERE id=$1")
        .bind(menu)
        .fetch_one(pool)
        .await?;
    let mut sale = json!({"customer_id":"buyer","due_at":"2099-12-12T03:30:00Z","items":[{"menu_id":menu,"quantity":1,"unit_price_rp":4000,"price_version":version,"discount_source":"none","discount_rp":0}]});
    let draft = a
        .call("POST", "invoices/drafts", "default-tax", sale.clone(), 200)
        .await;
    assert_eq!(draft["data"]["total_rp"], 4450);
    let mut discounted = sale.clone();
    discounted["items"][0]["discount_source"] = json!("campaign");
    discounted["items"][0]["discount_rp"] = json!(100);
    discounted["items"][0]["campaign_id"] = id.clone();
    discounted["issued_at"] = json!("2090-01-01T00:00:00Z");
    a.call(
        "POST",
        "invoices/drafts",
        "future-campaign",
        discounted.clone(),
        404,
    )
    .await;
    discounted.as_object_mut().unwrap().remove("issued_at");
    a.call(
        "PATCH",
        "campaigns",
        "today",
        json!({"id":id,"start_date":"2020-01-01"}),
        200,
    )
    .await;
    let saved = a
        .call("POST", "invoices/drafts", "promo-draft", discounted, 200)
        .await;
    assert_eq!(saved["data"]["total_rp"], 4339);
    a.call(
        "PATCH",
        "campaigns",
        "today-off",
        json!({"id":id,"active":false}),
        200,
    )
    .await;
    a.call(
        "POST",
        &format!(
            "invoices/{}/issue",
            saved["data"]["invoice_id"].as_str().unwrap()
        ),
        "revalidate",
        json!({}),
        409,
    )
    .await;
    sale["tax"] = json!({"enabled":false});
    assert_eq!(
        a.call("POST", "invoices/drafts", "no-tax", sale, 200).await["data"]["total_rp"],
        4000
    );
    a.call(
        "PATCH",
        "settings/tax",
        "off",
        json!({"tax_enabled":false}),
        200,
    )
    .await;
    assert_eq!(
        a.call(
            "GET",
            &format!("invoices/{}", draft["data"]["invoice_id"].as_str().unwrap()),
            "",
            Value::Null,
            200
        )
        .await["data"]["total_rp"],
        4450
    );
    let path = "audit-logs?action=POST%20campaigns&limit=1&page=2";
    let logs = a.call("GET", path, "", Value::Null, 200).await;
    assert_eq!(logs["data"]["total_items"], 2);
    assert_eq!(logs["data"]["total_pages"], 2);
    assert_eq!(logs["data"]["items"][0].as_object().unwrap().len(), 6);
    assert_eq!(
        b.call("GET", path, "", Value::Null, 200).await["data"]["total_items"],
        0
    );
    a.call("GET", "audit-logs?limit=101", "", Value::Null, 400)
        .await;
    a.call(
        "GET",
        "audit-logs?end_date=2020-01-01&start_date=2021-01-01",
        "",
        Value::Null,
        400,
    )
    .await;
    Ok(())
}
#[path = "../imports/integration.rs"]
mod imports_tests;

async fn business_flow(pool: &sqlx::PgPool, b: &Client) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO cash_accounts(id,profile_id,name,opening_balance_rp,balance_rp,opening_balance_date) VALUES('flow','b','Kas',1000000,1000000,'2026-01-01')").execute(pool).await?;
    let buyer = b
        .call(
            "POST",
            "partners",
            "flow-partner",
            json!({"name":"Mitra","role":"both","address":"Bogor","note":"Tes","email":"t@example.invalid"}),
            200,
        )
        .await["data"]["id"]
        .clone();
    let ing=b.call("POST","ingredients","flow-ing",json!({"name":"Tepung","category":"Bahan","base_unit":"g","stock_base":0,"minimum_base":0,"base_unit_price_rp":200}),200).await["data"]["id"].clone();
    let menu=b.call("POST","menus","flow-menu",json!({"name":"Paket","batch_portions":1,"selling_price_rp":150000,"recipe":[{"ingredient_id":ing,"qty_base":100}]}),200).await["data"]["id"].clone();
    let mut purchase = json!({"receipt_number":" BON-1 ","supplier_id":buyer,"cash_account_id":"flow","date":"2026-12-12","items":[{"ingredient_id":ing,"qty_base":1000,"total_price_rp":200000}]});
    let saved = b
        .call("POST", "purchases", "flow-buy", purchase.clone(), 200)
        .await;
    assert_eq!(saved["data"]["receipt_number"], "BON-1");
    purchase["receipt_number"] = json!("bon-1");
    let duplicate = b
        .call("POST", "purchases", "duplicate", purchase.clone(), 409)
        .await;
    assert_eq!(duplicate["errors"][0]["code"], "DUPLICATE_RECEIPT");
    for (field, value) in [
        ("date", json!("2026-02-31")),
        ("supplier_id", json!("")),
        ("receipt_number", json!("é".repeat(33))),
    ] {
        let mut bad = purchase.clone();
        bad[field] = value;
        b.call("POST", "purchases", "invalid", bad, 400).await;
    }
    let mut tiny = purchase.clone();
    tiny["receipt_number"] = json!("small");
    tiny["items"][0]["qty_base"] = json!(100000);
    tiny["items"][0]["total_price_rp"] = json!(1);
    b.call("POST", "purchases", "tiny", tiny, 400).await;
    b.call(
        "PATCH",
        "menus/recipe",
        "tiny",
        json!({"id":menu,"batch_portions":5,"recipe":[{"ingredient_id":ing,"qty_base":0.001}]}),
        400,
    )
    .await;
    assert_eq!(
        b.call("GET", "search?q=TEPUNG", "", Value::Null, 200).await["data"]["items"][0]["id"],
        ing
    );
    b.call(
        "POST",
        "expenses",
        "flow-exp",
        json!({"title":"Listrik","cash_account_id":"flow","amount_rp":50000,"date":"2026-12-12"}),
        200,
    )
    .await;
    let mut sale = json!({"customer_id":buyer,"issued_at":"2026-12-12T03:00:00Z","due_at":"2026-12-15T03:00:00Z","tax":{"enabled":false},"items":[{"menu_id":menu,"quantity":2,"unit_price_rp":150000,"price_version":1,"discount_source":"none","discount_rp":0}]});
    let invoice = b
        .call("POST", "invoices", "flow-invoice", sale.clone(), 200)
        .await;
    let id = invoice["data"]["invoice_id"].as_str().unwrap();
    let balance = || {
        sqlx::query_scalar::<_, i64>("SELECT balance_rp FROM cash_accounts WHERE id='flow'")
            .fetch_one(pool)
    };
    assert_eq!(balance().await?, 750000);
    b.call(
        "POST",
        &format!("invoices/{id}/payment"),
        "flow-pay",
        json!({"cash_account_id":"flow","payment_method":"TUNAI","paid_at":"2026-12-12T04:00:00Z"}),
        200,
    )
    .await;
    sale["items"][0]["quantity"] = json!(1);
    sale["cash_account_id"] = json!("flow");
    sale["payment_method"] = json!("TUNAI");
    // Fail the last insert after inventory, invoice, payment and ledger writes.
    sqlx::query(
        "ALTER TABLE receipts ADD CONSTRAINT fail_last_write CHECK (profile_id <> 'b') NOT VALID",
    )
    .execute(pool)
    .await?;
    b.call("POST", "invoices/cash-sale", "flow-sale", sale.clone(), 400)
        .await;
    assert_eq!(balance().await?, 1050000);
    assert!(sqlx::query_scalar::<_,bool>("SELECT stock_base=800 AND (SELECT count(*) FROM payments WHERE profile_id='b')=1 AND (SELECT count(*) FROM invoices WHERE profile_id='b')=1 AND (SELECT count(*) FROM cash_movements WHERE profile_id='b')=3 FROM ingredients WHERE id=$1").bind(ing.as_str().unwrap()).fetch_one(pool).await?);
    sqlx::query("ALTER TABLE receipts DROP CONSTRAINT fail_last_write")
        .execute(pool)
        .await?;
    let mut requests = tokio::task::JoinSet::new();
    for _ in 0..20 {
        let client = Client {
            app: b.app.clone(),
            token: b.token.clone(),
        };
        let body = sale.clone();
        requests.spawn(async move {
            client
                .call("POST", "invoices/cash-sale", "flow-sale", body, 200)
                .await["data"]
                .clone()
        });
    }
    let first = requests.join_next().await.unwrap().unwrap();
    while let Some(result) = requests.join_next().await {
        assert_eq!(result.unwrap(), first)
    }
    assert_eq!(balance().await?, 1200000);
    let range = "start_date=2026-12-12&end_date=2026-12-12";
    let report = b
        .call(
            "GET",
            &format!("reports/cash-flow?cash_account_id=flow&{range}"),
            "",
            Value::Null,
            200,
        )
        .await;
    for (field, value) in [
        ("opening_balance_rp", 1000000),
        ("cash_in_rp", 450000),
        ("cash_out_rp", 250000),
        ("net_cash_flow_rp", 200000),
        ("closing_balance_rp", 1200000),
    ] {
        assert_eq!(report["data"][field], value, "{field}")
    }
    let summary = b
        .call(
            "GET",
            &format!("dashboard/summary?{range}"),
            "",
            Value::Null,
            200,
        )
        .await;
    assert_eq!(summary["data"]["received_revenue_rp"], 450000);
    assert_eq!(summary["data"]["total_expenses_rp"], 250000);
    assert_eq!(summary["data"]["total_cash_rp"], 1200000);
    assert_eq!(summary["data"]["net_cash_flow_rp"], 200000);
    assert_eq!(summary["data"]["invoices"]["outstanding_rp"], 0);
    let accounts = b.call("GET", "cash-accounts", "", Value::Null, 200).await;
    assert!(accounts["data"]["items"]
        .as_array()
        .unwrap()
        .iter()
        .any(|v| v["id"] == "flow" && v["balance_rp"] == 1200000));
    let stock = b.call("GET", "ingredients", "", Value::Null, 200).await;
    assert!(stock["data"]["items"]
        .as_array()
        .unwrap()
        .iter()
        .any(|v| v["id"] == ing && v["stock_base"].as_f64() == Some(700.0)));
    b.call(
        "PATCH",
        "partners",
        "clear",
        json!({"id":buyer,"address":"","note":"","email":""}),
        200,
    )
    .await;
    let partners = b.call("GET", "partners", "", Value::Null, 200).await;
    let partner = partners["data"]["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["id"] == buyer)
        .unwrap();
    for key in ["email", "address", "note"] {
        assert!(partner.get(key).is_none());
    }
    b.call("GET", "search?q=TEPUNG&profile_id=a", "", Value::Null, 400)
        .await;
    assert!(
        sqlx::query_scalar::<_, bool>("SELECT stock_base=700 FROM ingredients WHERE id=$1")
            .bind(ing.as_str().unwrap())
            .fetch_one(pool)
            .await?
    );
    sale["items"][0]["quantity"] = json!(7);
    race(b, "invoices/cash-sale", &sale).await;
    assert!(
        sqlx::query_scalar::<_, bool>("SELECT stock_base=0 FROM ingredients WHERE id=$1")
            .bind(ing.as_str().unwrap())
            .fetch_one(pool)
            .await?
    );
    purchase.as_object_mut().unwrap().remove("receipt_number");
    purchase["items"][0]["total_price_rp"] = json!(2250000);
    race(b, "purchases", &purchase).await;
    assert_eq!(balance().await?, 0);
    b.call(
        "PATCH",
        "menus",
        "disable",
        json!({"id":menu,"active":false}),
        200,
    )
    .await;
    b.call(
        "POST",
        &format!("menus/{}/hpp-approval", menu.as_str().unwrap()),
        "inactive",
        json!({"approval_type":"selling_price","selling_price_rp":170000,"expected_version":1}),
        404,
    )
    .await;
    // A separate writer inserts a purchase before the role change can acquire its row lock.
    sqlx::query(
        "INSERT INTO partners(id,profile_id,name,role) VALUES ('locked','b','Locked','both')",
    )
    .execute(pool)
    .await?;
    let mut writer = pool.begin().await?;
    sqlx::query("INSERT INTO purchases(id,profile_id,cash_account_id,supplier_id,purchase_date,total_rp) VALUES ('pending','b','flow','locked',current_date,1)").execute(&mut *writer).await?;
    let finish = async {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        writer.commit().await
    };
    let (result, commit) = tokio::join!(
        b.call(
            "PATCH",
            "partners",
            "role-race",
            json!({"id":"locked","role":"customer"}),
            409
        ),
        finish
    );
    commit?;
    assert_eq!(result["errors"][0]["code"], "IN_USE");
    Ok(())
}

async fn race(client: &Client, path: &str, body: &Value) {
    let send = |key: &str| {
        client.app.clone().oneshot(
            Request::builder()
                .uri(format!("/api/v1/{path}"))
                .method("POST")
                .header("authorization", format!("Bearer {}", client.token))
                .header("content-type", "application/json")
                .header("idempotency-key", key)
                .body(Body::from(body.to_string()))
                .unwrap(),
        )
    };
    let (a, b) = tokio::join!(send("limited-a"), send("limited-b"));
    let mut results = [a.unwrap().status().as_u16(), b.unwrap().status().as_u16()];
    results.sort();
    assert_eq!(results, [200, 409], "{path}");
}
