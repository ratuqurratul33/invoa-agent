use super::*;
use crate::master_data::tests::{cleanup, database};
struct Fixture;
impl AgentProvider for Fixture {
    fn interpret<'a>(&'a self, prompt: &'a str) -> Reply<'a> {
        Box::pin(async move {
            let (name, args) = match prompt {
                "p" => (
                    "prepare_purchase_draft",
                    json!({"cash_account":"c","ingredient_id":"i","supplier_id":"buyer","quantity":1,"unit":"kg","total_price_rp":1000}),
                ),
                "e" => (
                    "prepare_expense_draft",
                    json!({"cash_account":"c","title":"Air","amount_rp":100}),
                ),
                "i" => (
                    "prepare_invoice_draft",
                    json!({"customer_id":"buyer","items":[{"menu_id":"m","qty":1}],"due_date":"2099-01-01"}),
                ),
                "s" => (
                    "prepare_cash_sale_draft",
                    json!({"customer_id":"buyer","cash_account":"c","items":[{"menu_id":"m","qty":1}]}),
                ),
                "?" => (
                    "clarify",
                    json!({"question":"Berapa?","reason":"missing_amount","candidates":[]}),
                ),
                _ => return None,
            };
            Some(Call {
                name: name.into(),
                args,
            })
        })
    }
}
#[tokio::test]
async fn offline_and_guards() {
    assert!(Offline.interpret("test").await.is_none());
    let rt = guard::RateLimiter::new(10, Duration::from_secs(60));
    for _ in 0..10 {
        rt.check("a").unwrap()
    }
    assert!(rt.check("a").is_err());
    assert!(rt.check("b").is_ok());
    assert!(ToolRegistry::load()
        .unwrap()
        .validate_call(
            "prepare_expense_draft",
            &json!({"title":"Air","amount_rp":100,"profile_id":"b"})
        )
        .is_err());
}
#[tokio::test]
#[ignore = "Disposable PostgreSQL"]
async fn approval_flow() {
    let (admin, name, pool) = database().await.unwrap();
    sqlx::raw_sql("INSERT INTO users(id,email,display_name,clerk_user_id) VALUES ('u','a@example.invalid','A','user_a');
 INSERT INTO business_profiles(id,owner_user_id,name) VALUES ('a','u','A');
 INSERT INTO partners(id,profile_id,name,role) VALUES ('buyer','a','Buyer','both');
 INSERT INTO cash_accounts(id,profile_id,name,balance_rp) VALUES ('c','a','Kas',10000);
 INSERT INTO ingredients(id,profile_id,name,category,base_unit,base_unit_price_rp,latest_purchase_price_rp) VALUES ('i','a','I','Bahan','g',2,2);
 INSERT INTO menu_items(id,profile_id,name,selling_price_rp) VALUES ('m','a','M',100);
 INSERT INTO recipe_components(id,profile_id,name,batch_portions) VALUES ('r','a','R',1);
 INSERT INTO recipe_lines(id,profile_id,recipe_component_id,ingredient_id,qty_base) VALUES ('l','a','r','i',10);
 INSERT INTO menu_compositions(id,profile_id,menu_item_id,recipe_component_id,portions_per_menu) VALUES ('x','a','m','r',1);").execute(&pool).await.unwrap();
    let scope = ProfileScope::from_lookup("u", "a").unwrap();
    let rt = Runtime {
        provider: Arc::new(Fixture),
        limit: guard::RateLimiter::new(20, Duration::from_secs(60)),
        tools: ToolRegistry::load().unwrap(),
    };
    macro_rules! run {
        ($op:expr,$target:expr,$key:expr,$body:expr) => {
            Request {
                scope: &scope,
                rt: &rt,
                sub: "user_a",
                key: $key,
                target: $target,
                op: $op,
                id: Uuid::new_v4(),
            }
            .run(&pool, $body)
            .await
        };
    }
    let first = json!({"expected_version":1});
    assert_eq!(
        run!("drafts", "a", "question", json!({"prompt":"?"})).unwrap()["kind"],
        "clarify"
    );
    assert!(matches!(
        run!("drafts", "a", "offline", json!({"prompt":"offline"})),
        Err(Error::Rejected(S::SERVICE_UNAVAILABLE, "AI_UNAVAILABLE", _))
    ));
    assert!(matches!(
        run!("approve", "other", "foreign", first.clone()),
        Err(Error::Rejected(S::NOT_FOUND, _, _))
    ));
    for k in ["p", "e", "i", "s", "cancel", "expire", "stale"] {
        let prompt = if k.len() == 1 { k } else { "e" };
        let result = run!("drafts", "a", k, json!({"prompt":prompt})).unwrap();
        let id = result["draft"]["id"].as_str().unwrap();
        assert_eq!(
            result,
            run!("drafts", "a", k, json!({"prompt":prompt})).unwrap()
        );
        let mut version = 1;
        match k {
            "p" => {
                let ttl = || {
                    sqlx::query_scalar::<_, String>(
                        "SELECT expires_at::text FROM agent_plans WHERE id=$1",
                    )
                    .bind(id)
                    .fetch_one(&pool)
                };
                let before = ttl().await.unwrap();
                let revised = run!(
                    "revise",
                    id,
                    "revision",
                    json!({"expected_version":1,"patch":{"quantity":2}})
                )
                .unwrap();
                assert_eq!(revised["version"], 2);
                assert_eq!(ttl().await.unwrap(), before);
                assert!(matches!(
                    run!("approve", id, k, first.clone()),
                    Err(Error::Rejected(S::CONFLICT, "STALE_DATA", _))
                ));
                assert_eq!(
                    sqlx::query_scalar::<_, i64>("SELECT count(*) FROM purchases")
                        .fetch_one(&pool)
                        .await
                        .unwrap(),
                    0
                );
                version = 2;
            }
            "cancel" => {
                run!("cancel", id, k, first.clone()).unwrap();
                continue;
            }
            "expire" => {
                sqlx::query("UPDATE agent_plans SET expires_at=now() WHERE id=$1")
                    .bind(id)
                    .execute(&pool)
                    .await
                    .unwrap();
                assert!(matches!(
                    run!("approve", id, k, first.clone()),
                    Err(Error::Rejected(S::CONFLICT, "PLAN_EXPIRED", _))
                ));
                continue;
            }
            "stale" => {
                let mut manual = pool.begin().await.unwrap();
                sqlx::query("SELECT id FROM business_profiles WHERE id='a' FOR NO KEY UPDATE")
                    .execute(&mut *manual)
                    .await
                    .unwrap();
                let expense=crate::master_data::cash::parse(&json!({"cash_account_id":"c","title":"Biaya","amount_rp":1,"date":"2026-12-12"})).unwrap();
                crate::master_data::cash::record(&mut manual, "a", expense, "manual")
                    .await
                    .unwrap();
                let release = async {
                    tokio::task::yield_now().await;
                    manual.commit().await.unwrap()
                };
                let (approval, ()) =
                    tokio::join!(async { run!("approve", id, k, first.clone()) }, release);
                assert!(matches!(
                    approval,
                    Err(Error::Rejected(S::CONFLICT, "STALE_DATA", _))
                ));
                continue;
            }
            _ => {}
        }
        let mut body = json!({"expected_version":version});
        if k == "i" {
            for (modify, restore) in [
                (
                    "UPDATE ingredients SET stock_base=stock_base+1",
                    "UPDATE ingredients SET stock_base=stock_base-1",
                ),
                (
                    "UPDATE menu_items SET is_available=false",
                    "UPDATE menu_items SET is_available=true",
                ),
                (
                    "UPDATE menu_items SET selling_price_rp=101",
                    "UPDATE menu_items SET selling_price_rp=100",
                ),
            ] {
                sqlx::query(modify).execute(&pool).await.unwrap();
                assert!(matches!(
                    run!("approve", id, k, body.clone()),
                    Err(Error::Rejected(S::CONFLICT, "STALE_DATA", _))
                ));
                sqlx::query(restore).execute(&pool).await.unwrap();
            }
            // Restoring a price increments its version again. Require fresh consent.
            assert!(matches!(
                run!("approve", id, k, body.clone()),
                Err(Error::Rejected(S::CONFLICT, "STALE_DATA", _))
            ));
            let fresh = run!(
                "revise",
                id,
                "fresh",
                json!({"expected_version":1,"patch":{"due_date":"2099-02-01"}})
            )
            .unwrap();
            body["expected_version"] = fresh["version"].clone();
        }
        let out = run!("approve", id, k, body.clone()).unwrap();
        assert_eq!(out["draft"]["status"], "approved");
        assert_eq!(out, run!("approve", id, k, body).unwrap());
    }
    for (table, n) in [
        ("cash_movements", 3),
        ("purchases", 1),
        ("expenses", 1),
        ("invoices", 2),
        ("ingredient_price_histories", 1),
        ("audit_logs", 14),
    ] {
        let count: i64 = sqlx::query_scalar(&format!(
            "SELECT count(*) FROM {table} WHERE source_channel='ai'"
        ))
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(count, n, "{table}");
    }
    assert!(sqlx::query_scalar::<_,bool>("SELECT stock_base=1980 AND base_unit_price_rp=2 AND (SELECT count(*) FROM receipts r JOIN payments p ON p.id=r.payment_id JOIN invoices i ON i.id=p.invoice_id WHERE i.source_channel='ai' AND i.status='paid')=1 AND (SELECT count(*) FROM invoices WHERE status='unpaid')=1 FROM ingredients WHERE id='i'").fetch_one(&pool).await.unwrap());
    cleanup(admin, name, pool).await.unwrap()
}

#[tokio::test]
#[ignore = "Disposable PostgreSQL"]
async fn draft_creation_does_not_hold_profile_lock_during_ai_call() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::sync::Notify;

    struct SlowProvider {
        entered: Arc<Notify>,
        release: Arc<Notify>,
        calls: Arc<AtomicUsize>,
    }
    impl AgentProvider for SlowProvider {
        fn interpret<'a>(&'a self, _: &'a str) -> Reply<'a> {
            let entered = self.entered.clone();
            let release = self.release.clone();
            let calls = self.calls.clone();
            Box::pin(async move {
                calls.fetch_add(1, Ordering::SeqCst);
                entered.notify_one();
                release.notified().await;
                Some(Call {
                    name: "prepare_expense_draft".into(),
                    args: json!({"cash_account":"c","title":"Air","amount_rp":100}),
                })
            })
        }
    }

    let (admin, name, pool) = database().await.unwrap();
    sqlx::raw_sql(
        "INSERT INTO users(id,email,display_name,clerk_user_id) VALUES ('u','a@example.invalid','A','user_a');
         INSERT INTO business_profiles(id,owner_user_id,name) VALUES ('a','u','A');
         INSERT INTO cash_accounts(id,profile_id,name,balance_rp) VALUES ('c','a','Kas',10000);",
    )
    .execute(&pool)
    .await
    .unwrap();

    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let calls = Arc::new(AtomicUsize::new(0));
    let scope = ProfileScope::from_lookup("u", "a").unwrap();
    let rt = Runtime {
        provider: Arc::new(SlowProvider {
            entered: entered.clone(),
            release: release.clone(),
            calls: calls.clone(),
        }),
        limit: guard::RateLimiter::new(10, Duration::from_secs(60)),
        tools: ToolRegistry::load().unwrap(),
    };
    let body = json!({"prompt":"beli air 100"});
    let ai_body = body.clone();
    let ai_future = async {
        Request {
            scope: &scope,
            rt: &rt,
            sub: "user_a",
            key: "slow-draft-1",
            target: "a",
            op: "drafts",
            id: Uuid::new_v4(),
        }
        .run(&pool, ai_body)
        .await
    };

    let manual_future = async {
        // Wait until provider.interpret() is actively running.
        entered.notified().await;

        // A manual write locking business_profiles must complete immediately (no deadlock/block).
        let manual_result = tokio::time::timeout(Duration::from_secs(2), async {
            let mut manual = pool.begin().await.unwrap();
            sqlx::query("SELECT id FROM business_profiles WHERE id='a' FOR NO KEY UPDATE")
                .execute(&mut *manual)
                .await
                .unwrap();
            let expense = crate::master_data::cash::parse(
                &json!({"cash_account_id":"c","title":"Listrik","amount_rp":500,"date":"2026-12-12"}),
            )
            .unwrap();
            crate::master_data::cash::record(&mut manual, "a", expense, "manual")
                .await
                .unwrap();
            manual.commit().await.unwrap();
        })
        .await;
        assert!(
            manual_result.is_ok(),
            "manual transaction should not block while AI provider is running"
        );
        release.notify_one();
    };

    let (first, ()) = tokio::join!(ai_future, manual_future);
    let first = first.unwrap();
    assert_eq!(first["kind"], "draft");
    assert_eq!(first["draft"]["impact"]["cash_before_rp"], 9500);
    assert_eq!(calls.load(Ordering::SeqCst), 1);

    // Replaying the completed draft request must not invoke the AI provider again.
    let replay = Request {
        scope: &scope,
        rt: &rt,
        sub: "user_a",
        key: "slow-draft-1",
        target: "a",
        op: "drafts",
        id: Uuid::new_v4(),
    }
    .run(&pool, body)
    .await
    .unwrap();
    assert_eq!(replay, first);
    assert_eq!(calls.load(Ordering::SeqCst), 1);

    cleanup(admin, name, pool).await.unwrap()
}
