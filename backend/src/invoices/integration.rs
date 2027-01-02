use super::*;
pub(super) async fn invoice_flow(
    pool: &sqlx::PgPool,
    a: &Client,
    b: &Client,
    menu: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO partners(id,profile_id,name,role) VALUES ('buyer','a','Kedai Uji','customer')",
    )
    .execute(pool)
    .await?;
    let version: i32 = sqlx::query_scalar("SELECT price_version FROM menu_items WHERE id=$1")
        .bind(menu)
        .fetch_one(pool)
        .await?;
    let sale = json!({"customer_id":"buyer","issued_at":"2026-12-12T03:30:00Z","due_at":"2099-12-12T03:30:00Z","items":[{"menu_id":menu,"quantity":2,"unit_price_rp":4000,"price_version":version,"discount_source":"manual","discount_rp":500}],"tax":{"enabled":true,"rate_pct":11}});
    let mut wrong = sale.clone();
    wrong["items"][0]["price_version"] = json!(version + 1);
    a.call("POST", "invoices", "stale", wrong, 409).await;
    let draft = a
        .call("POST", "invoices/drafts", "draft", sale.clone(), 200)
        .await;
    let id = draft["data"]["invoice_id"].as_str().unwrap();
    let path = format!("invoices/{id}");
    assert_eq!(draft["data"]["total_rp"], 7770);
    b.call("GET", &path, "", Value::Null, 404).await;
    let list = a
        .call(
            "GET",
            "invoices?status=draft&q=Kedai&page=1&limit=10",
            "",
            Value::Null,
            200,
        )
        .await;
    assert_eq!(list["data"]["total_items"], 1);
    assert_eq!(
        list["data"]["items"][0]["lines"][0]["manual_discount_rp"],
        500
    );
    a.call("GET", "invoices?limit=101", "", Value::Null, 400)
        .await;
    a.call("POST", &format!("{path}/issue"), "issue", json!({}), 200)
        .await;
    a.call(
        "POST",
        &format!("{path}/deliver"),
        "deliver",
        json!({}),
        200,
    )
    .await;
    a.call("POST", &format!("{path}/cancel"), "cancel", json!({}), 409)
        .await;
    let payment =
        json!({"cash_account_id":"kas","payment_method":"TUNAI","paid_at":"2027-01-02T00:00:00Z"});
    let pay = format!("{path}/payment");
    let (x, y) = tokio::join!(
        a.call("POST", &pay, "pay", payment.clone(), 200),
        a.call("POST", &pay, "pay", payment.clone(), 200)
    );
    assert_eq!(x["data"], y["data"]);
    a.call("POST", &pay, "other", payment, 409).await;
    let receipt = x["data"]["receipt_id"].as_str().unwrap();
    let sale_id = a
        .call("POST", "invoices", "normal", sale.clone(), 200)
        .await;
    let cancel = format!(
        "invoices/{}/cancel",
        sale_id["data"]["invoice_id"].as_str().unwrap()
    );
    a.call("POST", &cancel, "cn", json!({}), 200).await;
    a.call("POST", &cancel, "cn2", json!({}), 409).await;
    let mut cash = sale;
    cash["cash_account_id"] = json!("kas");
    cash["payment_method"] = json!("TRANSFER");
    a.call("POST", "invoices/cash-sale", "cashsale", cash.clone(), 404)
        .await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM invoices")
            .fetch_one(pool)
            .await?,
        2
    );
    cash["payment_method"] = json!("TUNAI");
    let paid = a
        .call("POST", "invoices/cash-sale", "cashsale", cash, 200)
        .await;
    assert_eq!(paid["data"]["status"], "paid");
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT balance_rp FROM cash_accounts WHERE id='kas'")
            .fetch_one(pool)
            .await?,
        19440
    );
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM receipts")
            .fetch_one(pool)
            .await?,
        2
    );
    // A paid invoice must never be reversed.
    a.call(
        "POST",
        &format!("{path}/cancel"),
        "after-paid",
        json!({}),
        409,
    )
    .await;
    let mut expensive = cash_for_test(menu, version);
    expensive["items"][0]["quantity"] = json!(100000);
    a.call("POST", "invoices", "short", expensive, 409).await;
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM invoices")
            .fetch_one(pool)
            .await?,
        3
    );
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT stock_base::bigint FROM ingredients WHERE name='Gula' AND profile_id='a'"
        )
        .fetch_one(pool)
        .await?,
        108
    );
    let extra = a
        .call(
            "POST",
            "invoices",
            "race",
            cash_for_test(menu, version),
            200,
        )
        .await;
    let other = extra["data"]["invoice_id"].as_str().unwrap();
    let race = format!("invoices/{other}/payment");
    let run = |key: &'static str| {
        let req=Request::builder().uri(format!("/api/v1/{race}")).method("POST")
          .header("authorization",format!("Bearer {}",a.token)).header("content-type","application/json").header("idempotency-key",key)
          .body(Body::from(json!({"cash_account_id":"kas","payment_method":"TUNAI","paid_at":"2027-01-02T00:00:00Z"}).to_string())).unwrap();
        a.app.clone().oneshot(req)
    };
    let (a1, a2) = tokio::join!(run("race1"), run("race2"));
    let mut statuses = [a1.unwrap().status().as_u16(), a2.unwrap().status().as_u16()];
    statuses.sort();
    assert_eq!(statuses, [200, 409]);
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM receipts")
            .fetch_one(pool)
            .await?,
        3
    );
    for url in [format!("{path}/pdf"), format!("receipts/{receipt}/pdf")] {
        b.call("GET", &url, "", Value::Null, 404).await;
        let req = Request::builder()
            .uri(format!("/api/v1/{url}"))
            .header("authorization", format!("Bearer {}", a.token))
            .body(Body::empty())
            .unwrap();
        let res = a.app.clone().oneshot(req).await.unwrap();
        assert_eq!(res.status(), 200);
        assert_eq!(res.headers()["content-type"], "application/pdf");
        assert!(to_bytes(res.into_body(), 2_000_000)
            .await
            .unwrap()
            .starts_with(b"%PDF-"));
    }
    sqlx::query("INSERT INTO invoices(id,profile_id,invoice_number,customer_id,status,issue_date,due_date,subtotal_rp,tax_base_rp,total_rp,is_historical,source_channel)
    VALUES('legacy','a','LEGACY','buyer','unpaid','2020-01-01','2020-01-02',500,500,500,true,'csv')").execute(pool).await?;
    let stock = || {
        sqlx::query_scalar::<_,Value>("SELECT jsonb_build_array((SELECT count(*) FROM stock_movements),(SELECT jsonb_object_agg(id,stock_base) FROM ingredients))").fetch_one(pool)
    };
    let before = stock().await?;
    let balance = || {
        sqlx::query_scalar::<_, i64>("SELECT balance_rp FROM cash_accounts WHERE id='kas'")
            .fetch_one(pool)
    };
    let cash_before = balance().await?;
    let payload =
        json!({"cash_account_id":"kas","payment_method":"TUNAI","paid_at":"2030-04-30T17:01:00Z"});
    let url = "invoices/legacy/payment";
    b.call("POST", url, "legacy", payload.clone(), 404).await;
    a.call(
        "POST",
        "invoices/legacy/cancel",
        "cancel-old",
        json!({}),
        409,
    )
    .await;
    let result = a.call("POST", url, "legacy", payload.clone(), 200).await;
    assert_eq!(result["data"]["status"], "paid");
    assert_eq!(result["data"]["is_historical"], true);
    a.call("POST", url, "legacy", payload.clone(), 200).await;
    a.call("POST", url, "legacy-again", payload, 409).await;
    assert_eq!(before, stock().await?);
    assert_eq!(balance().await?, cash_before + 500);
    assert_eq!(sqlx::query_scalar::<_,i64>("SELECT count(*) FROM payments p JOIN receipts r ON r.payment_id=p.id JOIN cash_movements m ON m.source_id=p.id WHERE p.invoice_id='legacy' AND m.direction='in' AND m.amount_rp=500").fetch_one(pool).await?,1);
    Ok(())
}

fn cash_for_test(menu: &str, version: i32) -> Value {
    json!({"customer_id":"buyer","due_at":"2099-12-12T03:30:00Z","items":[{"menu_id":menu,"quantity":1,"unit_price_rp":4000,"price_version":version,"discount_source":"none","discount_rp":0}]})
}
