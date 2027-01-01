//! Signs real RS256 tokens with a throwaway key and sends them through the Axum 0.8 middleware.
//! No Clerk credential is needed.
use axum::{
    Extension, Router,
    body::{Body, to_bytes},
    http::Request,
    middleware::from_fn_with_state,
    routing::get,
};
use invoa_agent_security::auth::{Session, Verifier, authorize};
use jsonwebtoken::{Algorithm, EncodingKey, Header, encode};
use rsa::{
    PrivateKey,
    pkcs8::{EncodePrivateKey, EncodePublicKey, LineEnding},
};
use serde_json::{Value, json};
use std::{
    sync::LazyLock,
    time::{SystemTime, UNIX_EPOCH},
};
use tower::ServiceExt;

const ISSUER: &str = "https://clerk.invoa.test";
const ORIGIN: &str = "https://invoa.test";

struct Keys {
    signing: EncodingKey,
    public_pem: String,
}

fn keys() -> Keys {
    let private = PrivateKey::new(&mut rand::rng(), 2048).unwrap();
    Keys {
        signing: EncodingKey::from_rsa_pem(
            private.to_pkcs8_pem(LineEnding::LF).unwrap().as_bytes(),
        )
        .unwrap(),
        public_pem: private
            .to_public_key()
            .to_public_key_pem(LineEnding::LF)
            .unwrap(),
    }
}

static TRUSTED: LazyLock<Keys> = LazyLock::new(keys);
static FOREIGN: LazyLock<Keys> = LazyLock::new(keys);

fn claims(patch: Value) -> Value {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let mut claims = json!({
        "iss": ISSUER, "sub": "user_a", "sid": "sess_a", "azp": ORIGIN,
        "nbf": now - 60, "exp": now + 60,
    });
    for (key, value) in patch.as_object().unwrap() {
        if value.is_null() {
            claims.as_object_mut().unwrap().remove(key);
        } else {
            claims[key] = value.clone();
        }
    }
    claims
}

fn sign(claims: Value, keys: &Keys) -> String {
    encode(&Header::new(Algorithm::RS256), &claims, &keys.signing).unwrap()
}

async fn call(authorization: Option<String>) -> (u16, Value) {
    // Hosting dashboards store the PEM on one line with literal \n.
    let pem = TRUSTED.public_pem.replace('\n', "\\n");
    let app = Router::new()
        .route(
            "/",
            get(|Extension(session): Extension<Session>| async move { axum::Json(session) }),
        )
        .route_layer(from_fn_with_state(
            Verifier::new(ISSUER, ORIGIN, &pem).unwrap(),
            authorize,
        ));
    let mut request = Request::builder().uri("/");
    if let Some(value) = authorization {
        request = request.header("authorization", value);
    }
    let response = app
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap();
    let status = response.status().as_u16();
    let bytes = to_bytes(response.into_body(), 4096).await.unwrap();
    (status, serde_json::from_slice(&bytes).unwrap())
}

async fn call_with(patch: Value) -> (u16, Value) {
    call(Some(format!("Bearer {}", sign(claims(patch), &TRUSTED)))).await
}

#[tokio::test]
async fn accepts_a_valid_token_and_ignores_a_profile_claim() {
    let (status, body) = call_with(json!({ "profile_id": "profile_other_shop" })).await;
    assert_eq!(status, 200);
    assert_eq!(body, json!({ "sub": "user_a" }));
}

#[tokio::test]
async fn separates_expired_from_invalid_tokens() {
    let expired = json!({ "nbf": 1_000, "exp": 2_000 });
    let (status, body) = call_with(expired.clone()).await;
    assert_eq!((status, &body["code"]), (401, &json!("AUTH_EXPIRED")));

    // A forged token must not learn that it would only be expired.
    let forged = format!("Bearer {}", sign(claims(expired), &FOREIGN));
    let (status, body) = call(Some(forged)).await;
    assert_eq!((status, &body["code"]), (401, &json!("UNAUTHENTICATED")));
}

#[tokio::test]
async fn rejects_untrusted_claims() {
    for patch in [
        json!({ "iss": "https://other.clerk.test" }),
        json!({ "azp": "https://evil.test" }),
        json!({ "azp": null }),
        json!({ "sts": "pending" }),
        json!({ "sid": null }),
        json!({ "sub": null }),
        json!({ "sub": "admin" }),
        json!({ "nbf": null }),
        json!({ "exp": null }),
        json!({ "nbf": 9_000_000_000_u64, "exp": 9_000_000_060_u64 }),
    ] {
        let (status, body) = call_with(patch.clone()).await;
        assert_eq!(
            (status, &body["code"]),
            (401, &json!("UNAUTHENTICATED")),
            "{patch}"
        );
    }
}

#[tokio::test]
async fn rejects_missing_malformed_and_non_rs256_credentials() {
    let token = sign(claims(json!({})), &TRUSTED);
    let hs256 = encode(
        &Header::new(Algorithm::HS256),
        &claims(json!({})),
        &EncodingKey::from_secret(TRUSTED.public_pem.as_bytes()).unwrap(),
    )
    .unwrap();
    for header in [
        None,
        Some("Bearer ".into()),
        Some(token.clone()),
        Some(format!("Basic {token}")),
        Some("Bearer not.a.jwt".into()),
        Some(format!("Bearer {hs256}")),
        Some(format!("Bearer {}", "a".repeat(5_000))),
    ] {
        let (status, body) = call(header).await;
        assert_eq!((status, &body["code"]), (401, &json!("UNAUTHENTICATED")));
    }
}
