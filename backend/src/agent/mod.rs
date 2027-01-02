mod lifecycle;
mod preview;
use crate::{errors, master_data::success, state::AppState, transaction::Error};
use axum::{
    extract::{rejection::JsonRejection, MatchedPath, Path, State},
    http::StatusCode as S,
    routing::post,
    Extension, Json, Router,
};
use invoa_agent_security::{
    auth::{ProfileScope, Session},
    guard,
    tools::ToolRegistry,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::PgConnection;
use std::{future::Future, pin::Pin, sync::Arc, time::Duration};
use uuid::Uuid;

pub(crate) struct Call {
    pub name: String,
    pub args: Value,
}
pub(crate) type Reply<'a> = Pin<Box<dyn Future<Output = Option<Call>> + Send + 'a>>;
pub(crate) trait AgentProvider: Send + Sync {
    fn interpret<'a>(&'a self, prompt: &'a str) -> Reply<'a>;
}
struct Offline;
impl AgentProvider for Offline {
    fn interpret<'a>(&'a self, _: &'a str) -> Reply<'a> {
        Box::pin(async { None })
    }
}
struct Runtime {
    provider: Arc<dyn AgentProvider>,
    limit: guard::RateLimiter,
    tools: ToolRegistry,
}
pub fn router() -> Router<AppState> {
    let limit = std::env::var("AGENT_REQUESTS_PER_MINUTE")
        .ok()
        .and_then(|s| s.parse().ok())
        .filter(|n| *n > 0)
        .unwrap_or(10);
    with_provider(Arc::new(Offline), limit)
}
pub(crate) fn with_provider(provider: Arc<dyn AgentProvider>, limit: usize) -> Router<AppState> {
    let runtime = Runtime {
        provider,
        limit: guard::RateLimiter::new(limit, Duration::from_secs(60)),
        tools: ToolRegistry::load().expect("schema tool"),
    };
    Router::new()
        .route("/api/agent/drafts", post(handle))
        .route("/api/agent/drafts/{id}/revise", post(handle))
        .route("/api/agent/drafts/{id}/approve", post(handle))
        .route("/api/agent/drafts/{id}/cancel", post(handle))
        .layer(Extension(Arc::new(runtime)))
        .route_layer(axum::middleware::from_fn(crate::middleware::require_key))
}
fn invalid() -> Error {
    Error::Rejected(
        S::BAD_REQUEST,
        "VALIDATION_ERROR",
        "Periksa data dan pilihan transaksi.",
    )
}
fn stale() -> Error {
    Error::Rejected(
        S::CONFLICT,
        "STALE_DATA",
        "Data telah berubah. Periksa kembali pratinjau.",
    )
}
fn missing() -> Error {
    Error::Rejected(S::NOT_FOUND, "NOT_FOUND", "Data tidak ditemukan.")
}
fn unavailable() -> Error {
    Error::Rejected(
        S::SERVICE_UNAVAILABLE,
        "AI_UNAVAILABLE",
        "Layanan AI belum tersedia.",
    )
}
fn string(v: &Value) -> Result<&str, Error> {
    v.as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(invalid)
}
fn only(v: &Value, keys: &[&str]) -> Result<(), Error> {
    if v.as_object()
        .is_some_and(|m| m.keys().all(|k| keys.contains(&k.as_str())))
    {
        Ok(())
    } else {
        Err(invalid())
    }
}
#[allow(clippy::too_many_arguments)]
async fn handle(
    State(state): State<AppState>,
    Extension(scope): Extension<ProfileScope>,
    Extension(session): Extension<Session>,
    Extension(id): Extension<Uuid>,
    Extension(key): Extension<String>,
    Extension(rt): Extension<Arc<Runtime>>,
    path: MatchedPath,
    target: Option<Path<String>>,
    body: Result<Json<Value>, JsonRejection>,
) -> Result<Json<Value>, errors::Failure> {
    let pool = state.pool.ok_or_else(|| errors::pending(id))?;
    let op = path.as_str().rsplit('/').next().unwrap();
    let target = target
        .map(|x| x.0)
        .unwrap_or_else(|| scope.profile_id().into());
    let body = body
        .map_err(|_| errors::failure(id, S::BAD_REQUEST, "VALIDATION_ERROR", "JSON tidak valid."))?
        .0;
    let req = Request {
        scope: &scope,
        sub: &session.sub,
        key: &key,
        target: &target,
        op,
        id,
        rt: &rt,
    };
    req.run(&pool, body)
        .await
        .map(|data| success(id, data))
        .map_err(|e| match e {
            Error::Sql(e) => errors::database(id, e),
            Error::Rejected(s, c, m) => errors::failure(id, s, c, m),
        })
}
struct Request<'a> {
    scope: &'a ProfileScope,
    sub: &'a str,
    key: &'a str,
    target: &'a str,
    op: &'a str,
    id: Uuid,
    rt: &'a Runtime,
}
impl Request<'_> {
    async fn run(&self, pool: &sqlx::PgPool, body: Value) -> Result<Value, Error> {
        let p = self.scope.profile_id();
        let op = format!("agent.{}", self.op);
        // Hash before SQL so neither replay storage nor SQL parameters contain the prompt.
        let hash = json!(format!("{:x}", Sha256::digest(body.to_string())));
        let prepared = if self.op == "drafts" {
            // Pre-check ownership and completed replay before calling the AI provider,
            // keeping no DB transaction or profile row lock open during external I/O.
            let owner = sqlx::query("SELECT p.id FROM business_profiles p JOIN users u ON p.owner_user_id=u.id WHERE p.id=$1 AND u.id=$2 AND u.clerk_user_id=$3")
                .bind(p)
                .bind(self.scope.user_id())
                .bind(self.sub)
                .fetch_optional(pool)
                .await?;
            if owner.is_none() {
                return Err(Error::Rejected(
                    S::FORBIDDEN,
                    "FORBIDDEN",
                    "Akses profil ditolak.",
                ));
            }
            if let Some((response, matched)) = sqlx::query_as::<_, (Value, bool)>(
                "SELECT response_body, request_fingerprint = sha256(convert_to(jsonb_build_array($4,$5)::text,'UTF8')) FROM api_idempotency WHERE profile_id=$1 AND operation=$2 AND idempotency_key=$3 AND response_body IS NOT NULL",
            )
            .bind(p)
            .bind(&op)
            .bind(self.key)
            .bind(self.target)
            .bind(&hash)
            .fetch_optional(pool)
            .await?
            {
                if matched {
                    return Ok(response);
                }
                return Err(Error::Rejected(
                    S::CONFLICT,
                    "DUPLICATE_REQUEST",
                    "Idempotency-Key sudah digunakan untuk request berbeda.",
                ));
            }
            Some(self.interpret(&body).await?)
        } else {
            None
        };
        let mut tx = pool.begin().await?;
        let owner=sqlx::query("SELECT p.id FROM business_profiles p JOIN users u ON p.owner_user_id=u.id WHERE p.id=$1 AND u.id=$2 AND u.clerk_user_id=$3 FOR NO KEY UPDATE OF p FOR SHARE OF u")
 .bind(p).bind(self.scope.user_id()).bind(self.sub).fetch_optional(&mut *tx).await?;
        if owner.is_none() {
            return Err(Error::Rejected(
                S::FORBIDDEN,
                "FORBIDDEN",
                "Akses profil ditolak.",
            ));
        }
        if let Some(v) = sqlx::query_scalar::<_, Value>(
            "SELECT response_body FROM claim_api_request($1,$2,$3,$4,$5)",
        )
        .bind(p)
        .bind(&op)
        .bind(self.key)
        .bind(self.target)
        .bind(hash)
        .fetch_optional(&mut *tx)
        .await?
        {
            tx.commit().await?;
            return Ok(v);
        }
        let result = if let Some(prepared) = prepared {
            self.save_draft(&mut tx, prepared).await?
        } else {
            self.change(&mut tx, body).await?
        };
        let draft = result.get("draft").unwrap_or(&result);
        if let Some(plan) = draft["id"].as_str() {
            sqlx::query("INSERT INTO audit_logs(id,profile_id,actor_user_id,source_channel,action,entity_type,entity_id,plan_version,after_json,outcome,trace_id)
 VALUES(gen_random_uuid()::text,$1,$2,'ai',$3,'agent_plan',$4,$5,$6,$7,$8)").bind(p).bind(self.scope.user_id()).bind(&op).bind(plan).bind(draft["version"].as_i64().unwrap_or(1) as i32).bind(json!({"status":draft["status"],"transaction_id":result["transaction_id"]})).bind(if self.op=="cancel"{"cancelled"}else{"success"}).bind(self.id.to_string()).execute(&mut *tx).await?;
        }
        sqlx::query("SELECT complete_api_request($1,$2,$3,200,$4)")
            .bind(p)
            .bind(op)
            .bind(self.key)
            .bind(&result)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(result)
    }
}

#[cfg(test)]
mod tests;
