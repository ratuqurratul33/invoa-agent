#![cfg(feature = "postgres")]
use invoa_ocr_csv::*;
use postgres::{Client, NoTls};

const PROFILE: &str = "profile_mochi_hipud_demo";
const OWNER: &str = "user_owner_mochi";
const CASH: &str = "cash_kas_utama";

fn database() -> Client {
    let mut db = Client::connect(
        &std::env::var("TEST_DB").expect("Set TEST_DB to a disposable PostgreSQL database"),
        NoTls,
    )
    .unwrap();
    let schema: String = db
        .query_one(
            "select 'test_' || replace(gen_random_uuid()::text,'-','')",
            &[],
        )
        .unwrap()
        .get(0);
    db.batch_execute(&format!(
        "CREATE SCHEMA {schema}; SET search_path TO {schema}"
    ))
    .unwrap();
    // 0006 targets public.invoices explicitly. Its stock helper is tested in a
    // dedicated database by stock.integration.mjs, outside these isolated schemas.
    for file in [
        "migrations/0001_initial_schema.sql",
        "migrations/0002_confirmation_replay.sql",
        "migrations/0003_clerk_identity.sql",
        "migrations/0004_api_idempotency.sql",
        "migrations/0005_ingredient_version.sql",
        "seed/0001_mochi_hipud_seed.sql",
    ] {
        let dir = std::env::var("DATA_HPP").unwrap_or_else(|_| "../data-hpp".into());
        db.batch_execute(&std::fs::read_to_string(format!("{dir}/{file}")).unwrap())
            .unwrap();
    }
    db
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn purchase_survives_store_recreation_and_does_not_change_hpp() {
    let mut db = database();
    assert!(
        PostgresImportStore::new(&mut db, PROFILE, "intruder", CASH)
            .context()
            .is_err()
    );
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let ctx = store.context().unwrap();
    let draft = extract_purchase_draft(
        "ocr1",
        include_bytes!("fixtures/bon-gula-10kg.svg"),
        &ctx,
        &SyntheticSvgReceiptExtractor,
    )
    .unwrap();
    let pending = store.context().unwrap();
    assert_eq!(pending.find_cash_account(CASH).unwrap().balance_rp, 1000000);
    assert_eq!(
        pending
            .find_ingredient("ing_gula")
            .unwrap()
            .stock_base_scaled,
        5000 * QTY_SCALE
    );
    assert!(!store.confirm_purchase(&draft, 1, "pay").unwrap().replayed);
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    assert!(store.confirm_purchase(&draft, 1, "pay").unwrap().replayed);
    let ctx = store.context().unwrap();
    assert_eq!(ctx.find_cash_account(CASH).unwrap().balance_rp, 825000);
    let sugar = ctx.find_ingredient("ing_gula").unwrap();
    assert_eq!(sugar.stock_base_scaled, 15000 * QTY_SCALE);
    assert_eq!(sugar.base_unit_price_scaled, 150000);
    assert_eq!(sugar.latest_purchase_price_scaled, 175000);
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn five_datasets_and_replay() {
    let mut db = database();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    for (dataset, text) in [
        (CsvDataset::Customer, include_str!("fixtures/customers.csv")),
        (CsvDataset::Material, include_str!("fixtures/materials.csv")),
        (CsvDataset::Recipe, include_str!("fixtures/recipes.csv")),
        (CsvDataset::Invoice, include_str!("fixtures/invoices.csv")),
        (CsvDataset::Expense, include_str!("fixtures/expenses.csv")),
    ] {
        let name = dataset.as_str();
        let before = store.context().unwrap();
        let preview = preview_csv_import(
            name,
            "data.csv",
            text,
            dataset,
            &before,
            CsvPreviewOptions::default(),
        )
        .unwrap();
        let pending = store.context().unwrap();
        assert_eq!(
            pending.existing_customer_names,
            before.existing_customer_names
        );
        assert_eq!(
            pending.existing_material_names,
            before.existing_material_names
        );
        assert_eq!(pending.existing_recipe_keys, before.existing_recipe_keys);
        assert_eq!(pending.existing_invoice_keys, before.existing_invoice_keys);
        assert_eq!(pending.existing_expense_keys, before.existing_expense_keys);
        assert_eq!(
            pending.existing_batch_fingerprints,
            before.existing_batch_fingerprints
        );
        assert_eq!(pending.find_cash_account(CASH).unwrap().balance_rp, 1000000);
        let result = store.confirm_csv(&preview, 1, name).unwrap();
        assert_eq!(
            (
                result.imported_count,
                result.duplicate_count,
                result.error_count
            ),
            (2, 1, 1),
            "{name}"
        );
        assert!(store.confirm_csv(&preview, 1, name).unwrap().replayed);
        assert_eq!(
            store.confirm_csv(&preview, 1, "other").unwrap_err().code,
            ErrorCode::DuplicateRequest
        );
        let ctx = store.context().unwrap();
        assert_eq!(
            ctx.find_cash_account(CASH).unwrap().balance_rp,
            if dataset == CsvDataset::Expense {
                963000
            } else {
                1000000
            }
        );
        let again = preview_csv_import(
            "other",
            "copy.csv",
            text,
            dataset,
            &ctx,
            CsvPreviewOptions::default(),
        )
        .unwrap();
        assert_eq!(again.summary.valid, 0, "{name}");
    }
    let ctx = store.context().unwrap();
    assert_eq!(
        ctx.find_ingredient_by_name("Gula Aren")
            .unwrap()
            .stock_base_scaled,
        2000000
    );
    assert_eq!(
        ctx.find_ingredient("ing_gula").unwrap().stock_base_scaled,
        5000000
    );
    assert_eq!(db.query_one("SELECT count(*) FROM invoices WHERE is_historical AND status='paid' AND source_channel='csv'",&[]).unwrap().get::<_,i64>(0),1);
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn failure_on_second_expense_rolls_back_then_historical_retry_preserves_cash() {
    let mut db = database();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let ctx = store.context().unwrap();
    let text =
        "Biaya,Tanggal,Total,Kas\nGas,2026-12-22,950000,Kas Utama\nAir,2026-12-22,60000,Kas Utama";
    let preview = preview_csv_import(
        "exp",
        "exp.csv",
        text,
        CsvDataset::Expense,
        &ctx,
        Default::default(),
    )
    .unwrap();
    assert_eq!(
        store.confirm_csv(&preview, 1, "key").unwrap_err().code,
        ErrorCode::InsufficientBalance
    );
    let ctx = store.context().unwrap();
    assert_eq!(ctx.find_cash_account(CASH).unwrap().balance_rp, 1000000);
    assert!(ctx.existing_expense_keys.is_empty());
    assert!(ctx.existing_batch_fingerprints.is_empty());
    let preview = preview_csv_import(
        "exp",
        "exp.csv",
        text,
        CsvDataset::Expense,
        &ctx,
        CsvPreviewOptions {
            expense_mode: ExpenseImportMode::Historical,
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(
        store
            .confirm_csv(&preview, 1, "key")
            .unwrap()
            .imported_count,
        2
    );
    assert_eq!(
        store
            .context()
            .unwrap()
            .find_cash_account(CASH)
            .unwrap()
            .balance_rp,
        1000000
    );
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn concurrent_approvals_only_debit_once() {
    let mut db = database();
    let schema: String = db
        .query_one("SELECT current_schema()::text", &[])
        .unwrap()
        .get(0);
    let ctx = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH)
        .context()
        .unwrap();
    let preview = preview_csv_import(
        "concurrent",
        "exp.csv",
        include_str!("fixtures/expenses.csv"),
        CsvDataset::Expense,
        &ctx,
        Default::default(),
    )
    .unwrap();
    let barrier = std::sync::Barrier::new(2);
    std::thread::scope(|s| {
        let run = || {
            let mut client = Client::connect(&std::env::var("TEST_DB").unwrap(), NoTls).unwrap();
            client
                .batch_execute(&format!("SET search_path TO {schema}"))
                .unwrap();
            barrier.wait();
            PostgresImportStore::new(&mut client, PROFILE, OWNER, CASH)
                .confirm_csv(&preview, 1, "same")
                .unwrap()
                .replayed
        };
        let a = s.spawn(run);
        let b = s.spawn(run);
        assert_ne!(a.join().unwrap(), b.join().unwrap());
    });
    let ctx = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH)
        .context()
        .unwrap();
    assert_eq!(ctx.find_cash_account(CASH).unwrap().balance_rp, 963000);
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn csv_rejects_changed_cells_and_reused_key_for_another_version() {
    let mut db = database();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let ctx = store.context().unwrap();
    let preview = preview_csv_import(
        "people",
        "people.csv",
        include_str!("fixtures/customers.csv"),
        CsvDataset::Customer,
        &ctx,
        Default::default(),
    )
    .unwrap();
    let mut changed = preview.clone();
    changed.rows[0]
        .values
        .insert("Telepon".into(), "1234".into());
    assert_eq!(
        store.confirm_csv(&changed, 1, "confirm").unwrap_err().code,
        ErrorCode::ConflictVersion
    );
    store.confirm_csv(&preview, 1, "confirm").unwrap();
    let newer = revise_csv_preview(&preview, PROFILE, 1, Default::default(), &ctx).unwrap();
    assert_eq!(
        store.confirm_csv(&newer, 2, "confirm").unwrap_err().code,
        ErrorCode::DuplicateRequest
    );
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn receipt_number_is_scoped_to_supplier() {
    let mut db = database();
    db.execute(
        "INSERT INTO partners(id,profile_id,role,name) VALUES('other',$1,'supplier','Toko Baru')",
        &[&PROFILE],
    )
    .unwrap();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let extract = |id: &str, ctx: &ProfileContext| {
        extract_purchase_draft(
            id,
            include_bytes!("fixtures/bon-gula-10kg.svg"),
            ctx,
            &SyntheticSvgReceiptExtractor,
        )
        .unwrap()
    };
    let first = extract("one", &store.context().unwrap());
    store.confirm_purchase(&first, 1, "a").unwrap();
    let ctx = store.context().unwrap();
    let second = extract("two", &ctx);
    assert_eq!(
        store.confirm_purchase(&second, 1, "b").unwrap_err().code,
        ErrorCode::DuplicateRequest
    );
    let revised = revise_ocr_draft(
        &second,
        PROFILE,
        1,
        OcrDraftPatch {
            supplier_id: Some("other".into()),
            ..Default::default()
        },
        &ctx,
    )
    .unwrap();
    store.confirm_purchase(&revised, 2, "c").unwrap();
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn replay_does_not_require_an_active_cash_account() {
    let mut db = database();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let draft = extract_purchase_draft(
        "one",
        include_bytes!("fixtures/bon-gula-10kg.svg"),
        &store.context().unwrap(),
        &SyntheticSvgReceiptExtractor,
    )
    .unwrap();
    store.confirm_purchase(&draft, 1, "a").unwrap();
    db.execute(
        "UPDATE cash_accounts SET is_active=false WHERE id=$1",
        &[&CASH],
    )
    .unwrap();
    assert!(
        PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH)
            .confirm_purchase(&draft, 1, "a")
            .unwrap()
            .replayed
    );
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn approval_checks_the_selected_account() {
    let mut db = database();
    db.execute("INSERT INTO cash_accounts(id,profile_id,name,opening_balance_rp,balance_rp) VALUES('bank',$1,'Bank',50000,50000)",&[&PROFILE]).unwrap();
    let ctx = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH)
        .context()
        .unwrap();
    let preview = preview_csv_import(
        "bank",
        "exp.csv",
        "Biaya,Tanggal,Total,Kas\nGas,2026-12-22,20000,Bank",
        CsvDataset::Expense,
        &ctx,
        Default::default(),
    )
    .unwrap();
    assert_eq!(preview.impact.cash_before_rp, Some(50000));
    assert_eq!(preview.impact.cash_after_rp, Some(30000));
    db.execute(
        "UPDATE cash_accounts SET balance_rp=40000 WHERE id='bank'",
        &[],
    )
    .unwrap();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    assert_eq!(
        store.confirm_csv(&preview, 1, "bank").unwrap_err().code,
        ErrorCode::ConflictVersion
    );
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn split_expenses_show_each_debit() {
    let mut db = database();
    db.execute("INSERT INTO cash_accounts(id,profile_id,name,opening_balance_rp,balance_rp) VALUES('bank',$1,'Bank',50000,50000)",&[&PROFILE]).unwrap();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let ctx = store.context().unwrap();
    let preview = preview_csv_import(
        "split",
        "expenses.csv",
        "Biaya,Tanggal,Total,Kas\nGas,2026-12-22,20000,Bank\nAir,2026-12-22,5000,Kas Utama",
        CsvDataset::Expense,
        &ctx,
        Default::default(),
    )
    .unwrap();
    assert_eq!(preview.impact.cash_after_rp, None);
    assert_eq!(preview.impact.cash_by_account["bank"].after_rp, 30000);
    assert_eq!(preview.impact.cash_by_account[CASH].after_rp, 995000);
    store.confirm_csv(&preview, 1, "split").unwrap();
    let ctx = store.context().unwrap();
    assert_eq!(ctx.find_cash_account("bank").unwrap().balance_rp, 30000);
    assert_eq!(ctx.find_cash_account(CASH).unwrap().balance_rp, 995000);
}

#[test]
#[ignore = "requires disposable PostgreSQL and PR #18"]
fn historical_invoice_groups_lines_without_payment() {
    let mut db = database();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let ctx = store.context().unwrap();
    let text = "Nomor,Pelanggan,Tanggal,Item,Jumlah,Harga,Total,Status\nA-1,Bu Sari,2026-12-22,Mochi,2,10000,20000,Lunas\nA-1,Bu Sari,2026-12-22,Es,1,5000,5000,Lunas";
    let preview = preview_csv_import(
        "paid",
        "paid.csv",
        text,
        CsvDataset::Invoice,
        &ctx,
        Default::default(),
    )
    .unwrap();
    assert!(!store.confirm_csv(&preview, 1, "paid").unwrap().replayed);
    let mut retry = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    assert!(retry.confirm_csv(&preview, 1, "paid").unwrap().replayed);
    let balance = retry.context().unwrap();
    assert_eq!(balance.find_cash_account(CASH).unwrap().balance_rp, 1000000);
    assert_eq!(
        db.query_one(
            "SELECT count(*) FROM cash_movements WHERE profile_id=$1",
            &[&PROFILE],
        )
        .unwrap()
        .get::<_, i64>(0),
        1,
        "only the opening balance may be present"
    );
    let row=db.query_one("SELECT i.total_rp,count(l.id),count(p.id) FROM invoices i JOIN invoice_lines l ON i.id=l.invoice_id LEFT JOIN payments p ON p.invoice_id=i.id WHERE i.invoice_number='A-1' AND i.is_historical GROUP BY i.id",&[]).unwrap();
    assert_eq!(
        (
            row.get::<_, i64>(0),
            row.get::<_, i64>(1),
            row.get::<_, i64>(2)
        ),
        (25000, 2, 0)
    );
}

#[test]
#[ignore = "requires disposable PostgreSQL"]
fn ocr_audit_minimizes_data_and_replays_only_matching_input() {
    let mut db = database();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    let draft = extract_purchase_draft(
        "privacy",
        include_bytes!("fixtures/bon-gula-10kg.svg"),
        &store.context().unwrap(),
        &SyntheticSvgReceiptExtractor,
    )
    .unwrap();
    for invalid in ["", " bad", "bad\nkey", "key\t"] {
        assert_eq!(
            store.confirm_purchase(&draft, 1, invalid).unwrap_err().code,
            ErrorCode::InvalidInput
        );
    }
    let approved = store.confirm_purchase(&draft, 1, "confirmed").unwrap();
    let mut altered = draft.clone();
    altered.total_price_rp += 1;
    assert_eq!(
        store
            .confirm_purchase(&altered, 1, "confirmed")
            .unwrap_err()
            .code,
        ErrorCode::DuplicateRequest
    );
    assert_eq!(
        store
            .confirm_purchase(&draft, 1, "confirmed")
            .unwrap()
            .draft,
        approved.draft
    );
    let audit: serde_json::Value = db
        .query_one(
            "SELECT after_json FROM audit_logs WHERE trace_id='confirmed'",
            &[],
        )
        .unwrap()
        .get(0);
    assert!(audit["draft"].get("raw_extraction").is_none());
    // Legacy audit rows stored the complete draft.
    db.execute("UPDATE audit_logs SET after_json=jsonb_set(after_json,'{draft}',$1) WHERE trace_id='confirmed'",&[&serde_json::json!(approved.draft)]).unwrap();
    let mut store = PostgresImportStore::new(&mut db, PROFILE, OWNER, CASH);
    assert!(
        store
            .confirm_purchase(&draft, 1, "confirmed")
            .unwrap()
            .replayed
    );
}
