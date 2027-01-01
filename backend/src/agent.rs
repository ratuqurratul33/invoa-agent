//! `POST /api/agent/drafts`. The agent only prepares drafts. Cash and stock never change here.
use crate::{
    errors::{self, Failure},
    state::AppState,
};
use axum::{
    extract::{rejection::JsonRejection, DefaultBodyLimit, State},
    http::{HeaderMap, StatusCode},
    middleware,
    routing::post,
    Extension, Json, Router,
};
use invoa_agent_security::{
    agent::Reply,
    assistant::Message,
    auth::Session,
    store::{resolve_scope, StoreError},
};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

/// A client cannot send a profile: unknown fields are rejected.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CreateDraft {
    prompt: String,
    #[serde(default, rename = "source")]
    _source: Option<Source>,
}

#[derive(Deserialize)]
enum Source {
    #[serde(rename = "AI")]
    Ai,
}

/// The caller wraps these routes in `middleware::authenticate`.
pub fn routes() -> Router<AppState> {
    Router::new().route(
        "/api/agent/drafts",
        post(create)
            .route_layer(middleware::from_fn(crate::middleware::require_key))
            .layer(DefaultBodyLimit::max(8 * 1024)),
    )
}

async fn create(
    State(state): State<AppState>,
    Extension(session): Extension<Session>,
    Extension(id): Extension<Uuid>,
    headers: HeaderMap,
    body: Result<Json<CreateDraft>, JsonRejection>,
) -> Result<Json<Value>, Failure> {
    let Json(body) = body.map_err(|rejection| {
        errors::failure(
            id,
            rejection.status(),
            "VALIDATION_ERROR",
            "Isi permintaan tidak valid.",
        )
    })?;
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let request_id = id.to_string();
    let message = Message {
        prompt: &body.prompt,
        // `require_key` already proved that there is exactly one readable key.
        idempotency_key: headers
            .get("idempotency-key")
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default(),
        request_id: &request_id,
    };
    let reply = async {
        let scope = resolve_scope(pool, &session).await?;
        state.agent.respond(pool, &scope, message).await
    }
    .await
    .map_err(|error| failure(id, error))?;
    let message = match reply {
        Reply::Draft { .. } => "Draft menunggu persetujuan",
        Reply::Clarify { .. } => "Agent membutuhkan penjelasan",
        Reply::Answer { .. } => "Jawaban agent",
    };
    Ok(Json(json!({
        "success": true, "data": reply, "message": message, "request_id": request_id
    })))
}

fn failure(id: Uuid, error: StoreError) -> Failure {
    match error {
        StoreError::Rejected(error) => errors::security(id, error),
        StoreError::Database(error) => {
            tracing::error!(%id, %error, "agent database error");
            errors::failure(
                id,
                StatusCode::INTERNAL_SERVER_ERROR,
                "INTERNAL_ERROR",
                "Permintaan gagal diproses.",
            )
        }
    }
}

#[cfg(test)]
#[path = "../../modules/agent-security/rust/tests/common/mod.rs"]
mod common;

/// Requests pass the whole router with real RS256 tokens. The LLM is a local HTTP server.
#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::Request,
    };
    use invoa_agent_security::{assistant::Assistant, auth::Verifier, llm::ChatCompletions};
    use jsonwebtoken::{encode, Algorithm, EncodingKey, Header};
    use rsa::{
        pkcs8::{EncodePrivateKey, EncodePublicKey, LineEnding},
        PrivateKey,
    };
    use sqlx::PgPool;
    use std::{
        sync::{Arc, LazyLock, Mutex},
        time::{Duration, SystemTime, UNIX_EPOCH},
    };
    use tower::ServiceExt;

    const ORIGIN: &str = "http://localhost:5173";
    const ISSUER: &str = "https://clerk.invoa.test";
    const BUY: &str =
        r#"{"prompt":"Catat pembelian gula 10 kg Rp175.000 dari Kas Utama","source":"AI"}"#;

    static KEYS: LazyLock<(EncodingKey, String)> = LazyLock::new(|| {
        let private = PrivateKey::new(&mut rand::rng(), 2048).unwrap();
        let pem = private.to_pkcs8_pem(LineEnding::LF).unwrap();
        let public = private.to_public_key();
        (
            EncodingKey::from_rsa_pem(pem.as_bytes()).unwrap(),
            public.to_public_key_pem(LineEnding::LF).unwrap(),
        )
    });

    fn token(sub: &str) -> String {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs();
        let claims = json!({
            "iss": ISSUER, "sub": sub, "sid": "sess_a", "azp": ORIGIN,
            "nbf": now - 60, "exp": now + 300, "profile_id": "profile_mochi_hipud_demo",
        });
        encode(&Header::new(Algorithm::RS256), &claims, &KEYS.0).unwrap()
    }

    fn app(pool: Option<PgPool>, model: Option<ChatCompletions>) -> Router {
        crate::routes::router(
            vec![ORIGIN.parse().unwrap()],
            AppState {
                agent: Arc::new(Assistant::new(model)),
                pool,
                verifier: Some(Verifier::new(ISSUER, ORIGIN, &KEYS.1).unwrap()),
            },
        )
    }

    async fn send(
        app: &Router,
        token: Option<&str>,
        key: Option<&str>,
        body: &str,
    ) -> (u16, Value) {
        let mut request =
            Request::post("/api/agent/drafts").header("content-type", "application/json");
        if let Some(token) = token {
            request = request.header("authorization", format!("Bearer {token}"));
        }
        if let Some(key) = key {
            request = request.header("idempotency-key", key);
        }
        let request = request.body(Body::from(body.to_owned())).unwrap();
        let response = app.clone().oneshot(request).await.unwrap();
        let (status, id) = (
            response.status().as_u16(),
            response.headers()["x-request-id"]
                .to_str()
                .unwrap()
                .to_owned(),
        );
        let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
        let body: Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(body["request_id"], id);
        assert_eq!(body["success"], status == 200);
        (status, body)
    }

    fn code(body: &Value) -> &str {
        body["errors"][0]["code"].as_str().unwrap_or_default()
    }

    #[tokio::test]
    async fn rejects_bad_requests_before_any_data_access() {
        let app = app(None, None);
        let token = token("user_clerkMochi");
        let long = format!(r#"{{"prompt":"{}"}}"#, "a".repeat(9 * 1024));
        for (token, key, body, status, expected) in [
            (None, Some("k"), BUY, 401, "AUTH_INVALID"),
            (Some("palsu"), Some("k"), BUY, 401, "AUTH_INVALID"),
            (Some(token.as_str()), None, BUY, 400, "VALIDATION_ERROR"),
            (Some(&token), Some("k"), "{", 400, "VALIDATION_ERROR"),
            (
                Some(&token),
                Some("k"),
                r#"{"source":"AI"}"#,
                422,
                "VALIDATION_ERROR",
            ),
            (
                Some(&token),
                Some("k"),
                r#"{"prompt":"a","profile_id":"x"}"#,
                422,
                "VALIDATION_ERROR",
            ),
            (
                Some(&token),
                Some("k"),
                r#"{"prompt":"a","source":"manual"}"#,
                422,
                "VALIDATION_ERROR",
            ),
            (Some(&token), Some("k"), &long, 413, "VALIDATION_ERROR"),
            (Some(&token), Some("k"), BUY, 503, "DATA_UNAVAILABLE"),
        ] {
            let (got, reply) = send(&app, token, key, body).await;
            assert_eq!((got, code(&reply)), (status, expected), "{body:.60}");
        }
    }

    /// Answers with the queued assistant messages and records each request.
    async fn provider(replies: Vec<Value>) -> (ChatCompletions, Arc<Mutex<Vec<String>>>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let (log, queue) = (seen.clone(), Arc::new(Mutex::new(replies.into_iter())));
        let chat = move |body: String| {
            log.lock().unwrap().push(body);
            let reply = queue.lock().unwrap().next();
            async move {
                reply
                    .map(|message| Json(json!({ "choices": [{ "message": message }] })))
                    .ok_or(StatusCode::SERVICE_UNAVAILABLE)
            }
        };
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/v1", listener.local_addr().unwrap());
        let server = Router::new().route("/v1/chat/completions", post(chat));
        tokio::spawn(async move { axum::serve(listener, server).await.unwrap() });
        let timeout = Duration::from_secs(5);
        let client = ChatCompletions::new(&base, "model-a", None, None, timeout).unwrap();
        (client, seen)
    }

    fn buy(arguments: Value) -> Value {
        json!({ "role": "assistant", "content": null, "tool_calls": [{
            "id": "x", "type": "function",
            "function": { "name": "prepare_purchase_draft", "arguments": arguments.to_string() },
        }]})
    }

    async fn totals(pool: &PgPool) -> (i64, i64, i64, i64) {
        sqlx::query_as(
            "SELECT (SELECT balance_rp FROM cash_accounts WHERE id = 'cash_kas_utama'),
                    (SELECT stock_base::bigint FROM ingredients WHERE id = 'ing_gula'),
                    (SELECT count(*) FROM purchases), (SELECT count(*) FROM agent_plans)",
        )
        .fetch_one(pool)
        .await
        .unwrap()
    }

    #[tokio::test]
    #[ignore = "requires disposable PostgreSQL"]
    async fn conversation_becomes_one_draft_over_http() {
        let pool = common::database().await;
        let before = totals(&pool).await;
        let (model, seen) = provider(vec![
            buy(json!({ "ingredient": "BAHAN_1", "quantity": "JUMLAH_1" })),
            buy(json!({ "ingredient": "BAHAN_1", "quantity": "JUMLAH_1", "total": "NOMINAL_1" })),
            json!({ "role": "assistant", "content": "Sama-sama." }),
        ])
        .await;
        let app = app(Some(pool.clone()), Some(model));
        let token = token("user_clerkMochi");

        let first = r#"{"prompt":"beli gula 10 kg","source":"AI"}"#;
        let (status, question) = send(&app, Some(&token), Some("k1"), first).await;
        assert_eq!(
            (status, &question["data"]["kind"]),
            (200, &json!("clarify"))
        );

        let second = r#"{"prompt":"175rb dari kas utama","source":"AI"}"#;
        let (status, reply) = send(&app, Some(&token), Some("k2"), second).await;
        assert_eq!(status, 200, "{reply}");
        assert_eq!(reply["data"]["kind"], "draft");
        let draft = &reply["data"]["draft"];
        assert_eq!(draft["status"], "awaiting_approval");
        assert_eq!(draft["amount_rp"], 175_000);
        assert_eq!(draft["impact"]["cash_after_rp"], before.0 - 175_000);

        let (_, replay) = send(&app, Some(&token), Some("k2"), second).await;
        assert_eq!(&replay["data"], &reply["data"]);
        let (status, reused) = send(&app, Some(&token), Some("k2"), first).await;
        assert_eq!((status, code(&reused)), (409, "DUPLICATE_REQUEST"));

        let thanks = r#"{"prompt":"terima kasih"}"#;
        let (_, answer) = send(&app, Some(&token), Some("k3"), thanks).await;
        assert_eq!(answer["data"]["kind"], "answer");
        assert_eq!(
            totals(&pool).await,
            (before.0, before.1, before.2, before.3 + 1)
        );

        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 3);
        assert!(seen
            .iter()
            .all(|s| !s.contains("gula") && !s.contains("175")));
    }

    #[tokio::test]
    #[ignore = "requires disposable PostgreSQL"]
    async fn profile_comes_from_the_server_and_model_failures_stay_useful() {
        let pool = common::database().await;
        let before = totals(&pool).await;
        let app = app(Some(pool.clone()), None);

        // The token claims another owner's profile, which is ignored.
        let other = token("user_clerkOther");
        let (status, reply) = send(&app, Some(&other), Some("k"), BUY).await;
        assert_ne!(reply["data"]["kind"], "draft", "{status} {reply}");
        let (status, reply) = send(&app, Some(&token("user_clerkEmpty")), Some("k"), BUY).await;
        assert_eq!((status, code(&reply)), (403, "FORBIDDEN"));

        let owner = token("user_clerkMochi");
        let halo = r#"{"prompt":"halo"}"#;
        let (status, reply) = send(&app, Some(&owner), Some("k1"), halo).await;
        assert_eq!((status, code(&reply)), (502, "AI_UNAVAILABLE"));
        let rich = r#"{"prompt":"beli gula 10 kg 50jt tunai"}"#;
        let (status, reply) = send(&app, Some(&owner), Some("k2"), rich).await;
        assert_eq!((status, code(&reply)), (422, "INSUFFICIENT_CASH"));
        assert_eq!(totals(&pool).await, before);

        // The example from the API contract works without a model.
        let (status, reply) = send(&app, Some(&owner), Some("k3"), BUY).await;
        assert_eq!(
            (status, &reply["data"]["kind"]),
            (200, &json!("draft")),
            "{reply}"
        );

        sqlx::query("ALTER TABLE agent_plans RENAME TO hidden")
            .execute(&pool)
            .await
            .unwrap();
        let (status, reply) = send(&app, Some(&owner), Some("k4"), BUY).await;
        assert_eq!((status, code(&reply)), (500, "INTERNAL_ERROR"));
        assert!(!reply.to_string().contains("agent_plans"));
    }
}
