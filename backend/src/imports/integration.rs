use super::*;
const CSV: &str = "imports/csv/preview";
async fn upload(a: &Client, key: &str, kind: &str, bytes: &[u8], status: u16) -> Value {
    let (url, name, mime) = if kind == "ocr" {
        ("ocr/receipts", "test.png", "image/png")
    } else {
        (CSV, "test.csv", "text/csv")
    };
    let mut body = String::new();
    for (k, v) in [("cash_account_id", "import-cash"), ("dataset", kind)] {
        if (k == "dataset" && kind == "ocr") || (k == "cash_account_id" && kind == "customer") {
            continue;
        }
        body.push_str(&format!(
            "--test\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n"
        ));
    }
    let mut data=format!("{body}--test\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\nContent-Type: {mime}\r\n\r\n").into_bytes();
    data.extend_from_slice(bytes);
    data.extend_from_slice(b"\r\n--test--\r\n");
    let req = Request::builder()
        .uri(format!("/api/v1/{url}"))
        .method("POST")
        .header("authorization", format!("Bearer {}", a.token))
        .header("idempotency-key", key)
        .header("content-type", "multipart/form-data; boundary=test")
        .body(Body::from(data))
        .unwrap();
    let res = a.app.clone().oneshot(req).await.unwrap();
    let actual = res.status();
    let v: Value =
        serde_json::from_slice(&to_bytes(res.into_body(), 2000000).await.unwrap()).unwrap();
    assert_eq!(actual.as_u16(), status, "{key}: {v}");
    v["data"].clone()
}
pub(super) async fn flow(pool: &sqlx::PgPool, a: &Client, b: &Client) -> Result<(), sqlx::Error> {
    sqlx::raw_sql("INSERT INTO cash_accounts(id,profile_id,name,balance_rp) VALUES ('import-cash','a','Dana Impor',500000);
 INSERT INTO partners(id,profile_id,name,role) VALUES ('sup-import','a','Toko Bahan Jaya','supplier');
 INSERT INTO ingredients(id,profile_id,name,base_unit,category,base_unit_price_rp,latest_purchase_price_rp) VALUES ('sugar-import','a','Gula Pasir','g','Bahan',10,10);").execute(pool).await?;
    let balance = || {
        sqlx::query_scalar::<_, i64>("SELECT balance_rp FROM cash_accounts WHERE id='import-cash'")
            .fetch_one(pool)
    };
    let file = b"Pelanggan,Telepon\nNina,081200000003\nNina,081200000003\n";
    let preview = upload(a, "one", "customer", file, 200).await;
    assert_eq!(preview["summary"]["valid"], 1);
    assert_eq!(preview["summary"]["duplicate"], 1);
    assert!(preview.get("raw_rows").is_none());
    assert_eq!(preview, upload(a, "one", "customer", file, 200).await);
    let id = &preview["batch_id"];
    let first = json!({"batch_id":id,"expected_version":1});
    let confirm = "imports/csv/confirm";
    b.call("POST", confirm, "foreign", first.clone(), 404).await;
    let changed=a.call("PATCH",CSV,"edit",json!({"batch_id":id,"expected_version":1,"patch":{"row_edits":{"1":{"Telepon":"081200000004"}}}}),200).await;
    assert_eq!(changed["data"]["version"], 2);
    a.call("POST", confirm, "old", first, 409).await;
    let payload = json!({"batch_id":id,"expected_version":2});
    let done = a
        .call("POST", confirm, "import", payload.clone(), 200)
        .await;
    assert_eq!(
        a.call("POST", confirm, "import", payload.clone(), 200)
            .await["data"],
        done["data"]
    );
    a.call("POST", confirm, "again", payload, 409).await;
    upload(a, "other", "customer", file, 409).await;
    let exp = upload(
        a,
        "historical",
        "expense",
        b"Biaya,Tanggal,Total,Kas\nWifi,2026-12-12,1000,Dana Impor\n",
        200,
    )
    .await;
    assert_eq!(exp["expense_mode"], "historical");
    a.call(
        "POST",
        confirm,
        "history",
        json!({"batch_id":exp["batch_id"],"expected_version":1}),
        200,
    )
    .await;
    assert_eq!(balance().await?, 500000);
    let exp = upload(
        a,
        "live",
        "expense",
        b"Biaya,Tanggal,Total,Kas\nListrik Tes,2026-12-13,1500,Dana Impor\n",
        200,
    )
    .await;
    let id = &exp["batch_id"];
    a.call(
        "PATCH",
        CSV,
        "expense-mode",
        json!({"batch_id":id,"expected_version":1,"patch":{"expense_mode":"current_transaction"}}),
        200,
    )
    .await;
    assert_eq!(balance().await?, 500000);
    a.call(
        "POST",
        confirm,
        "debit",
        json!({"batch_id":id,"expected_version":2}),
        200,
    )
    .await;
    assert_eq!(balance().await?, 498500);
    let exp = upload(
        a,
        "cancel",
        "customer",
        b"Pelanggan,Telepon\nLala,081200000005\n",
        200,
    )
    .await;
    let cancel = json!({"batch_id":exp["batch_id"],"expected_version":1});
    a.call("POST", "imports/csv/cancel", "cancel", cancel.clone(), 200)
        .await;
    a.call("POST", confirm, "cancelled", cancel, 409).await;
    let exp = upload(
        a,
        "expired",
        "customer",
        b"Pelanggan,Telepon\nYaya,081200000006\n",
        200,
    )
    .await;
    sqlx::query("UPDATE import_batches SET created_at=now()-interval '25 hours' WHERE id=$1")
        .bind(exp["batch_id"].as_str().unwrap())
        .execute(pool)
        .await?;
    a.call(
        "POST",
        confirm,
        "expired",
        json!({"batch_id":exp["batch_id"],"expected_version":1}),
        409,
    )
    .await;
    upload(a, "large", "customer", &vec![b'a'; 1048577], 413).await;
    upload(a, "not-image", "ocr", b"bad", 400).await;
    let mut png = std::io::Cursor::new(Vec::new());
    image::DynamicImage::new_rgb8(2, 2)
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    let d = upload(a, "receipt", "ocr", png.get_ref(), 200).await;
    let id = d["id"].as_str().unwrap();
    let url = format!("ocr/receipts/{id}/confirm");
    let patch = json!({"id":id,"expected_version":1,"patch":{"supplier_id":"sup-import","ingredient_id":"sugar-import","unit":"kg","quantity_scaled":10000,"total_price_rp":175000}});
    a.call("PATCH", "ocr/receipts", "edit-ocr", patch, 200)
        .await;
    assert_eq!(balance().await?, 498500);
    let v = json!({"expected_version":2});
    b.call("POST", &url, "foreign", v.clone(), 404).await;
    a.call("POST", &url, "pay-ocr", v.clone(), 200).await;
    a.call("POST", &url, "pay-ocr", v, 200).await;
    assert_eq!(balance().await?, 323500);
    assert_eq!(sqlx::query_scalar::<_,i64>("SELECT stock_base::bigint FROM ingredients WHERE id='sugar-import' AND base_unit_price_rp=10").fetch_one(pool).await?,10000);
    let ledger = a
        .call(
            "GET",
            "cash-accounts/import-cash/movements",
            "",
            Value::Null,
            200,
        )
        .await;
    let entries = ledger["data"]["items"].as_array().unwrap();
    assert_eq!(entries.len(), 2);
    assert!(entries.iter().any(|m| m["source"] == "ocr"));
    assert!(entries.iter().any(|m| m["source"] == "csv"));
    let expenses = a.call("GET", "expenses", "", Value::Null, 200).await;
    assert!(expenses["data"]["items"]
        .as_array()
        .unwrap()
        .iter()
        .any(|r| r["source"] == "ocr" && r["receipt_number"] == "TBJ-20261224-01"));
    let duplicate=a.call("POST","purchases","same-ocr",json!({"supplier_id":"sup-import","receipt_number":" tbj-20261224-01 ","date":"2026-12-24","cash_account_id":"import-cash","items":[{"ingredient_id":"sugar-import","qty_base":50,"total_price_rp":500}]}),409).await;
    assert_eq!(duplicate["errors"][0]["code"], "DUPLICATE_RECEIPT");
    // Reproduce a purchase imported before 0008, without backfilling its number.
    let legacy_row = sqlx::query("UPDATE purchases SET receipt_number=NULL WHERE profile_id='a' AND source_channel='ocr' AND receipt_number='TBJ-20261224-01'")
        .execute(pool).await?;
    assert_eq!(legacy_row.rows_affected(), 1);
    let legacy = a.call("POST","purchases","legacy-ocr",json!({"supplier_id":"sup-import","receipt_number":"tbj-20261224-01","date":"2026-12-24","cash_account_id":"import-cash","items":[{"ingredient_id":"sugar-import","qty_base":50,"total_price_rp":500}]}),409).await;
    assert_eq!(legacy["errors"][0]["code"], "DUPLICATE_RECEIPT");
    assert_eq!(balance().await?, 323500);
    let repeat = upload(a, "repeat-ocr", "ocr", png.get_ref(), 200).await;
    let patch = json!({"id":repeat["id"],"expected_version":1,"patch":{"supplier_id":"sup-import","ingredient_id":"sugar-import","unit":"kg","quantity_scaled":10000,"total_price_rp":175000}});
    a.call("PATCH", "ocr/receipts", "repeat-edit", patch, 200)
        .await;
    let repeated = a
        .call(
            "POST",
            &format!("ocr/receipts/{}/confirm", repeat["id"].as_str().unwrap()),
            "repeat-confirm",
            json!({"expected_version":2}),
            409,
        )
        .await;
    assert_eq!(repeated["errors"][0]["code"], "DUPLICATE_RECEIPT");
    assert_eq!(balance().await?, 323500);
    let d = upload(a, "receipt-2", "ocr", png.get_ref(), 200).await;
    a.call(
        "POST",
        &format!("ocr/receipts/{}/cancel", d["id"].as_str().unwrap()),
        "cancel",
        json!({"expected_version":1}),
        200,
    )
    .await;
    Ok(())
}
