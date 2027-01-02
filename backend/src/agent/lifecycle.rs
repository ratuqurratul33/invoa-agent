use super::*;
use sqlx::Row;

fn safe_prompt(raw: &str) -> Result<String, Error> {
    let text = guard::validate_prompt(raw).map_err(|_| invalid())?;
    // Drop the entire sensitive message rather than leaking partial identifiers.
    if guard::ensure_no_sensitive_cloud_data(text).is_err() {
        return Err(invalid());
    }
    Ok(text
        .split_whitespace()
        .map(|w| if w.contains('@') { "[REDACTED]" } else { w })
        .collect::<Vec<_>>()
        .join(" "))
}
pub(super) enum Prepared {
    Clarify(Value),
    Call { name: String, args: Value },
}
fn clarify(question: &str) -> Value {
    json!({"kind":"clarify","question":question,"candidates":[]})
}
impl Request<'_> {
    /// Validate prompt, enforce rate limit, and call the AI provider with no DB lock held.
    pub(super) async fn interpret(&self, body: &Value) -> Result<Prepared, Error> {
        only(body, &["prompt", "source"])?;
        if body.get("source").is_some_and(|v| v != "AI") {
            return Err(invalid());
        }
        let prompt = safe_prompt(string(&body["prompt"])?)?;
        self.rt.limit.check(self.sub).map_err(|_| {
            Error::Rejected(
                S::TOO_MANY_REQUESTS,
                "RATE_LIMITED",
                "Coba lagi dalam satu menit.",
            )
        })?;
        let Call { name, args } =
            tokio::time::timeout(Duration::from_secs(10), self.rt.provider.interpret(&prompt))
                .await
                .ok()
                .flatten()
                .ok_or_else(unavailable)?;
        self.rt
            .tools
            .validate_call(&name, &args)
            .map_err(|_| invalid())?;
        if name == "clarify" {
            return Ok(Prepared::Clarify(
                json!({"kind":"clarify","question":args["question"],"candidates":args["candidates"]}),
            ));
        }
        if name != "prepare_invoice_draft"
            && args["cash_account"]
                .as_str()
                .is_none_or(|s| s.trim().is_empty())
        {
            return Ok(Prepared::Clarify(clarify("Akun kas mana yang digunakan?")));
        }
        if name == "prepare_invoice_draft" && args["due_date"].is_null() {
            return Ok(Prepared::Clarify(clarify("Kapan jatuh tempo invoice?")));
        }
        Ok(Prepared::Call { name, args })
    }
    pub(super) async fn save_draft(
        &self,
        c: &mut PgConnection,
        prepared: Prepared,
    ) -> Result<Value, Error> {
        let Prepared::Call { name, args } = prepared else {
            let Prepared::Clarify(value) = prepared else {
                unreachable!();
            };
            return Ok(value);
        };
        let id = Uuid::new_v4().to_string();
        let p = self.scope.profile_id();
        let preview = preview::build(c, p, &name, args).await?;
        let draft = preview.plan(&id, 1, "awaiting_approval");
        sqlx::query("INSERT INTO agent_plans(id,profile_id,action,summary,payload_json,impact_json,steps_json,status,idempotency_key,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,'awaiting_approval',$8,clock_timestamp()+interval '15 minutes')")
 .bind(&id).bind(p).bind(name).bind(string(&draft["summary"])?).bind(&preview.stored).bind(&draft["impact"]).bind(&draft["steps"]).bind(self.key).execute(c).await?;
        Ok(json!({"kind":"draft","draft":draft}))
    }
    pub(super) async fn change(&self, c: &mut PgConnection, body: Value) -> Result<Value, Error> {
        let revise = self.op == "revise";
        only(
            &body,
            if revise {
                &["expected_version", "patch"]
            } else {
                &["expected_version"]
            },
        )?;
        let p = self.scope.profile_id();
        let row=sqlx::query("SELECT version,action,status,payload_json,coalesce(expires_at<=clock_timestamp(),true) expired FROM agent_plans WHERE profile_id=$1 AND id=$2 FOR UPDATE")
 .bind(p).bind(self.target).fetch_optional(&mut *c).await?.ok_or_else(missing)?;
        let v: i32 = row.try_get("version")?;
        let status: String = row.try_get("status")?;
        if status == "expired" || row.try_get::<bool, _>("expired")? {
            return Err(expired());
        }
        if status != "awaiting_approval"
            || body["expected_version"].as_i64().ok_or_else(invalid)? != i64::from(v)
        {
            return Err(stale());
        }
        if self.op == "cancel" {
            self.close(c, "cancelled").await?;
            return Ok(json!({"id":self.target,"version":v,"status":"cancelled"}));
        }
        let name: String = row.try_get("action")?;
        let stored: Value = row.try_get("payload_json")?;
        let mut args = stored["args"].clone();
        if revise {
            let patch = &body["patch"];
            only(
                patch,
                &[
                    "quantity",
                    "amount_rp",
                    "note",
                    "items",
                    "cash_account",
                    "due_date",
                    "supplier_id",
                    "customer_id",
                    "ingredient_id",
                    "transaction_date",
                ],
            )?;
            if patch.as_object().is_none_or(|m| m.is_empty()) {
                return Err(invalid());
            }
            for (k, value) in patch.as_object().ok_or_else(invalid)? {
                match (k.as_str(), name.as_str()) {
                    ("amount_rp", "prepare_purchase_draft") => {
                        args["total_price_rp"] = value.clone()
                    }
                    ("amount_rp", "prepare_invoice_draft" | "prepare_cash_sale_draft") => {
                        if value != &stored["draft"]["amount_rp"] {
                            return Err(invalid());
                        }
                    }
                    _ => args[k] = value.clone(),
                }
            }
        }
        self.rt
            .tools
            .validate_call(&name, &args)
            .map_err(|_| invalid())?;
        let preview = preview::build(c, p, &name, args)
            .await
            .map_err(|e| match e {
                Error::Rejected(..) if !revise => stale(),
                _ => e,
            })?;
        if revise {
            let draft = preview.plan(self.target, v + 1, "awaiting_approval");
            let updated=sqlx::query("UPDATE agent_plans SET version=version+1,summary=$3,payload_json=$4,impact_json=$5,steps_json=$6,updated_at=now() WHERE id=$1 AND profile_id=$2 AND expires_at>clock_timestamp()")
 .bind(self.target).bind(p).bind(string(&draft["summary"])?).bind(preview.stored).bind(&draft["impact"]).bind(&draft["steps"]).execute(c).await?;
            if updated.rows_affected() != 1 {
                return Err(expired());
            }
            return Ok(draft);
        }
        if preview.stored != stored {
            return Err(stale());
        }
        let draft = preview.plan(self.target, v, "approved");
        let outcome = preview.execute(c, self.scope).await?;
        self.close(c, "approved").await?;
        Ok(json!({"draft":draft,"transaction_id":outcome.entity}))
    }
    async fn close(&self, c: &mut PgConnection, status: &str) -> Result<(), Error> {
        let updated=sqlx::query("UPDATE agent_plans SET status=$3,resolved_by=$4,resolved_at=now(),updated_at=now() WHERE profile_id=$1 AND id=$2 AND expires_at>clock_timestamp()")
 .bind(self.scope.profile_id()).bind(self.target).bind(status).bind(self.scope.user_id()).execute(c).await?;
        if updated.rows_affected() == 0 {
            return Err(expired());
        }
        Ok(())
    }
}
fn expired() -> Error {
    Error::Rejected(
        S::CONFLICT,
        "PLAN_EXPIRED",
        "Pratinjau kedaluwarsa. Buat ulang.",
    )
}
