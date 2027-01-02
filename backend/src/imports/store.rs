use super::*;
use core_import::{
    CsvImportPreview, CsvPreviewPatch, ExpenseImportMode, OcrPurchaseDraft, ReviewedImport,
};
use postgres::{Client, Transaction};
use serde::de::DeserializeOwned;
use std::time::Duration;

fn unavailable() -> OcrCsvError {
    err(Code::StorageUnavailable)
}
fn stale() -> OcrCsvError {
    err(Code::ConflictVersion)
}
fn decode<T: DeserializeOwned>(v: Value) -> Result<T> {
    serde_json::from_value(v).map_err(|_| invalid())
}
fn connect(raw: &str) -> Result<Client> {
    let mut url = url::Url::parse(raw).map_err(|_| unavailable())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    let options: Vec<_> = url
        .query_pairs()
        .filter(|(k, _)| k != "sslmode")
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    if options
        .iter()
        .any(|(k, _)| matches!(k.as_ref(), "host" | "hostaddr" | "sslrootcert"))
    {
        return Err(unavailable());
    }
    let plain = local
        && !url
            .query_pairs()
            .any(|(k, v)| k == "sslmode" && v != "disable");
    url.set_query(None);
    if !options.is_empty() {
        url.query_pairs_mut().extend_pairs(options);
    }
    let mut cfg = url
        .as_str()
        .parse::<postgres::Config>()
        .map_err(|_| unavailable())?;
    cfg.connect_timeout(Duration::from_secs(5));
    if plain && cfg.get_hosts().len() == 1 {
        return Ok(cfg
            .ssl_mode(postgres::config::SslMode::Disable)
            .connect(postgres::NoTls)?);
    }
    let tls = native_tls::TlsConnector::new().map_err(|_| unavailable())?;
    Ok(cfg
        .ssl_mode(postgres::config::SslMode::Require)
        .connect(postgres_native_tls::MakeTlsConnector::new(tls))?)
}

fn clean(mut v: Value) -> Value {
    if let Some(o) = v.as_object_mut() {
        for k in [
            "raw_rows",
            "row_overrides",
            "content_fingerprint",
            "raw_extraction",
        ] {
            o.remove(k);
        }
    }
    v
}
fn load(tx: &mut Transaction<'_>, j: &Job, id: &str) -> Result<Value> {
    let sql = if j.ocr {
        "SELECT corrected_payload_json,status='awaiting_approval' AND created_at>now()-interval '24 hours' FROM ocr_drafts WHERE profile_id=$1 AND id=$2 FOR UPDATE"
    } else {
        "SELECT column_mapping_json,status='preview' AND created_at>now()-interval '24 hours' FROM import_batches WHERE profile_id=$1 AND id=$2 FOR UPDATE"
    };
    let row = tx
        .query_opt(sql, &[&j.profile, &id])?
        .ok_or_else(|| err(Code::NotFound))?;
    if !row.get::<_, bool>(1) {
        return Err(stale());
    }
    let envelope: Value = row.try_get(0)?;
    let v = &envelope["value"];
    if envelope["owner"] != j.owner
        || v["profile_id"] != j.profile
        || v[if j.ocr { "id" } else { "batch_id" }] != id
    {
        return Err(err(Code::NotFound));
    }
    Ok(envelope)
}
fn save(
    tx: &mut Transaction<'_>,
    j: &Job,
    id: &str,
    value: &Value,
    cash: &str,
    new: bool,
) -> Result<()> {
    let p = &j.profile;
    let envelope = json!({"owner":j.owner,"cash":cash,"value":value});
    if j.ocr {
        if new {
            tx.execute("INSERT INTO ocr_drafts(id,profile_id,raw_extraction_json,corrected_payload_json,status) VALUES($1,$2,$3,$4,'awaiting_approval')",&[&id,p,&value["raw_extraction"],&envelope])?;
        } else {
            tx.execute("UPDATE ocr_drafts SET corrected_payload_json=$3,updated_at=now() WHERE id=$1 AND profile_id=$2",&[&id,p,&envelope])?;
        }
    } else {
        let count = |key: &str| value["summary"][key].as_i64().unwrap_or_default() as i32;
        let source = value["mapping_source"].as_str().ok_or_else(invalid)?;
        if new {
            // A temporary fingerprint never reserves the permanent content fingerprint.
            tx.execute("INSERT INTO import_batches(id,profile_id,dataset_type,filename,content_fingerprint,column_mapping_json,mapping_source,valid_count,duplicate_count,error_count,status)
 VALUES($1,$2,$3,$4,'preview:'||$1,$5,$6,$7,$8,$9,'preview')",&[&id,p,&value["dataset"].as_str().ok_or_else(invalid)?,&value["filename"].as_str().ok_or_else(invalid)?,&envelope,&source,&count("valid"),&count("duplicate"),&count("error")])?;
        } else {
            tx.execute("UPDATE import_batches SET column_mapping_json=$3,mapping_source=$4,valid_count=$5,duplicate_count=$6,error_count=$7 WHERE id=$1 AND profile_id=$2",&[&id,p,&envelope,&source,&count("valid"),&count("duplicate"),&count("error")])?;
        }
    }
    Ok(())
}

fn preview(
    tx: &mut Transaction<'_>,
    j: &Job,
    f: &upload::File,
    a: &Adapters,
    id: &str,
) -> Result<Value> {
    let financial = j.ocr || f.dataset == Some(core_import::CsvDataset::Expense);
    let cash = match &f.account {
        Some(c) => c.clone(),
        None if !financial => String::new(),
        None => {
            let accounts=tx.query("SELECT id FROM cash_accounts WHERE profile_id=$1 AND is_active ORDER BY id LIMIT 2",&[&j.profile])?;
            if accounts.len() > 1 {
                return Err(err(Code::NeedsCorrection));
            }
            accounts
                .first()
                .ok_or_else(|| err(Code::NeedsCorrection))?
                .get(0)
        }
    };
    let ctx = core_import::import_context(tx, &j.profile, &j.owner, &cash)?;
    let v = if let Some(dataset) = f.dataset {
        let options = core_import::CsvPreviewOptions {
            ai_suggester: None,
            expense_mode: f.mode,
            max_rows: None,
        };
        let text = std::str::from_utf8(&f.data).map_err(|_| invalid())?;
        let mut b = core_import::preview_csv_import(id, &f.name, text, dataset, &ctx, options)?;
        if b.is_duplicate_batch {
            return Err(err(Code::DuplicateRequest));
        }
        if let Some(mapper) = a
            .mapper
            .as_ref()
            .filter(|_| b.mapping.values().any(Option::is_none))
        {
            let options = core_import::CsvPreviewOptions {
                ai_suggester: Some(mapper.as_ref()),
                expense_mode: f.mode,
                max_rows: None,
            };
            let candidate =
                core_import::preview_csv_import(id, &f.name, text, dataset, &ctx, options)?;
            if candidate.mapping.values().flatten().count() > b.mapping.values().flatten().count()
                && candidate.summary.valid >= b.summary.valid
            {
                b = candidate;
            }
        }
        json!(b)
    } else {
        let extractor = a
            .extractor
            .as_ref()
            .ok_or_else(|| err(Code::OcrUnavailable))?;
        json!(core_import::extract_purchase_draft(
            id,
            &f.data,
            &ctx,
            extractor.as_ref()
        )?)
    };
    save(tx, j, id, &v, &cash, true)?;
    Ok(clean(v))
}

fn revise(
    tx: &mut Transaction<'_>,
    j: &Job,
    id: &str,
    version: u32,
    patch: &Value,
    env: &Value,
) -> Result<Value> {
    let cash = env["cash"].as_str().ok_or_else(stale)?;
    let ctx = core_import::import_context(tx, &j.profile, &j.owner, cash)?;
    let current = env["value"].clone();
    let fields = patch.as_object().ok_or_else(invalid)?;
    let v = if j.ocr {
        if fields.keys().any(|k| {
            !matches!(
                k.as_str(),
                "ingredient_id"
                    | "supplier_id"
                    | "cash_account_id"
                    | "quantity_scaled"
                    | "unit"
                    | "receipt_date"
                    | "receipt_number"
                    | "total_price_rp"
            )
        }) || fields.values().any(Value::is_null)
        {
            return Err(invalid());
        }
        json!(core_import::revise_ocr_draft(
            &decode(current)?,
            &j.profile,
            version,
            decode(patch.clone())?,
            &ctx
        )?)
    } else {
        if fields
            .keys()
            .any(|k| !matches!(k.as_str(), "row_edits" | "mapping" | "expense_mode"))
        {
            return Err(invalid());
        }
        let b: CsvImportPreview = decode(current)?;
        let mut patch = patch.clone();
        patch
            .as_object_mut()
            .unwrap()
            .entry("row_edits")
            .or_insert(json!({}));
        let change: CsvPreviewPatch = decode(patch)?;
        if change.expense_mode == Some(ExpenseImportMode::CurrentTransaction)
            && b.dataset != core_import::CsvDataset::Expense
        {
            return Err(invalid());
        }
        let next = core_import::revise_csv_preview(&b, &j.profile, version, change, &ctx)?;
        let mut seen = std::collections::HashSet::new();
        if next.mapping.values().flatten().any(|idx| !seen.insert(idx)) {
            return Err(invalid());
        }
        json!(next)
    };
    save(
        tx,
        j,
        id,
        &v,
        v["cash_account_id"].as_str().unwrap_or(cash),
        false,
    )?;
    Ok(clean(v))
}

fn finish(
    tx: &mut Transaction<'_>,
    j: &Job,
    id: &str,
    version: u32,
    cancel: bool,
    env: &Value,
) -> Result<Value> {
    let v = env["value"].clone();
    if cancel {
        let status = if j.ocr {
            let d = core_import::cancel_ocr_draft(&decode(v)?, &j.profile, version)?;
            tx.execute("UPDATE ocr_drafts SET status='cancelled',raw_extraction_json='{}',corrected_payload_json=NULL,updated_at=now() WHERE profile_id=$1 AND id=$2",&[&j.profile,&id])?;
            json!({"id":id,"status":d.status,"version":d.version})
        } else {
            let b = core_import::cancel_csv_import(&decode(v)?, &j.profile, version)?;
            tx.execute("UPDATE import_batches SET status='cancelled',column_mapping_json='{}' WHERE profile_id=$1 AND id=$2",&[&j.profile,&id])?;
            json!({"batch_id":id,"status":b.status,"version":b.version})
        };
        return Ok(status);
    }
    // The existing sinks INSERT final records. Consume only the locked staging row
    // in this same transaction. A failure restores the preview and all balances.
    let mut draft: OcrPurchaseDraft;
    let mut receipt = None;
    let batch: CsvImportPreview;
    let review = if j.ocr {
        draft = decode(v)?;
        receipt = crate::master_data::inventory::receipt(
            draft.receipt_number.as_deref(),
            draft.supplier_id.as_deref(),
        )
        .map_err(|_| invalid())?;
        draft.receipt_number = receipt.clone();
        if let Some(number) = &receipt {
            if tx.query_opt("SELECT 1 FROM purchases WHERE profile_id=$1 AND supplier_id=$2 AND lower(btrim(coalesce(receipt_number,CASE WHEN source_channel='ocr' THEN notes END)))=lower($3) LIMIT 1",&[&j.profile,&draft.supplier_id,number])?.is_some(){return Err(duplicate_receipt())}
        }
        tx.execute(
            "DELETE FROM ocr_drafts WHERE profile_id=$1 AND id=$2 AND status='awaiting_approval'",
            &[&j.profile, &id],
        )?;
        ReviewedImport::Ocr(&draft)
    } else {
        batch = decode(v)?;
        tx.execute(
            "DELETE FROM import_batches WHERE profile_id=$1 AND id=$2 AND status='preview'",
            &[&j.profile, &id],
        )?;
        ReviewedImport::Csv(&batch, env["cash"].as_str().ok_or_else(stale)?)
    };
    let result = core_import::confirm_in_transaction(tx, &j.owner, review, version, &j.key)?;
    // Bridge the OCR sink's legacy notes to migration 0008 before committing.
    if let Some(number) = receipt {
        let count=tx.execute("UPDATE purchases SET receipt_number=$3 WHERE profile_id=$1 AND source_channel='ocr' AND idempotency_key=$2",&[&j.profile,&j.key,&number]).map_err(|e|{
            if e.as_db_error().and_then(|db|db.constraint())==Some("uq_purchases_profile_supplier_receipt_norm"){duplicate_receipt()}else{e.into()}
        })?;
        if count != 1 {
            return Err(unavailable());
        }
    }
    Ok(result)
}

pub(super) fn run(j: Job, a: Adapters) -> Result<Value> {
    let (target, request) = match &j.action {
        Action::Upload(f) => {
            f.validate()?;
            if j.ocr && a.extractor.is_none() {
                return Err(err(Code::OcrUnavailable));
            }
            ("upload", f.fingerprint())
        }
        Action::Edit {
            target,
            version,
            patch,
            ..
        } => (target.as_str(), json!({"version":version,"patch":patch})),
    };
    let mut client = connect(&a.url)?;
    let mut tx = client.transaction()?;
    tx.batch_execute("SET LOCAL statement_timeout='15s'; SET LOCAL lock_timeout='5s'; SET LOCAL TIME ZONE 'Asia/Jakarta'")?;
    if tx.query_opt("SELECT b.id FROM business_profiles b JOIN users u ON b.owner_user_id=u.id WHERE b.id=$1 AND u.id=$2 AND u.clerk_user_id=$3 FOR UPDATE OF b FOR SHARE OF u",&[&j.profile,&j.owner,&j.sub])?.is_none(){return Err(err(Code::ForbiddenProfile))}
    let replay = tx
        .query_opt(
            "SELECT response_body FROM claim_api_request($1,$2,$3,$4,$5)",
            &[&j.profile, &j.op, &j.key, &target, &request],
        )
        .map_err(|e| {
            if e.code().is_some_and(|s| s.code() == "P0409") {
                err(Code::DuplicateRequest)
            } else {
                e.into()
            }
        })?;
    if let Some(row) = replay {
        let prior: Value = row.get(0);
        if let Some(id) = prior["preview_ref"].as_str() {
            let current = load(&mut tx, &j, id)?;
            if current["value"]["version"] != prior["version"] {
                return Err(stale());
            }
            return Ok(clean(current["value"].clone()));
        }
        return Ok(prior);
    }
    let (id, result, is_preview, confirmed) = match &j.action {
        Action::Upload(f) => {
            let id = Uuid::new_v4().to_string();
            let out = preview(&mut tx, &j, f, &a, &id)?;
            (id, out, true, false)
        }
        Action::Edit {
            target,
            version,
            patch,
            cancel,
        } => {
            let env = load(&mut tx, &j, target)?;
            if env["value"]["version"] != *version {
                return Err(stale());
            }
            let out = if let Some(patch) = patch {
                revise(&mut tx, &j, target, *version, patch, &env)?
            } else {
                finish(&mut tx, &j, target, *version, *cancel, &env)?
            };
            (
                target.clone(),
                out,
                patch.is_some(),
                patch.is_none() && !*cancel,
            )
        }
    };
    if !confirmed {
        let channel = if j.ocr { "ocr" } else { "csv" };
        tx.execute("INSERT INTO audit_logs(id,profile_id,actor_user_id,source_channel,action,entity_type,entity_id,plan_version,outcome)
 VALUES(gen_random_uuid()::text,$1,$2,$3,$4,$5,$6,$7,'success')",&[&j.profile,&j.owner,&channel,&j.op,&if j.ocr{"ocr_draft"}else{"import_batch"},&id,&(result["version"].as_u64().unwrap_or_default() as i32)])?;
    }
    let saved = if is_preview {
        json!({"preview_ref":id,"version":result["version"]})
    } else {
        result.clone()
    };
    tx.query_one(
        "SELECT complete_api_request($1,$2,$3,200,$4)",
        &[&j.profile, &j.op, &j.key, &saved],
    )?;
    tx.commit()?;
    Ok(result)
}

pub(crate) async fn expire(pool: sqlx::PgPool) {
    let mut interval = tokio::time::interval(Duration::from_secs(3600));
    loop {
        interval.tick().await;
        for sql in ["UPDATE import_batches SET status='cancelled',column_mapping_json='{}' WHERE status='preview' AND column_mapping_json ? 'owner' AND created_at<=now()-interval '24 hours'",
 "UPDATE ocr_drafts SET status='expired',raw_extraction_json='{}',corrected_payload_json=NULL,updated_at=now() WHERE status='awaiting_approval' AND corrected_payload_json ? 'owner' AND created_at<=now()-interval '24 hours'"]{
 if sqlx::query(sql).execute(&pool).await.is_err(){tracing::warn!("Pembersihan preview impor tertunda");}
 }
    }
}
