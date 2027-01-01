use crate::error::ApiError;
use axum::{
    Extension, Json,
    extract::{Request, State},
    middleware::Next,
    response::Response,
};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, errors::ErrorKind};
use serde::{Deserialize, Serialize};
use std::{env, sync::Arc};

/// Verified Clerk identity from a signed RS256 JWT. It proves who is calling,
/// not which business they own: a `profile_id` claim is ignored on purpose.
/// Resolve a [`ProfileScope`] through `users.clerk_user_id` before reading data.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Session {
    pub sub: String,
    #[serde(skip_serializing)]
    azp: String,
    #[serde(skip_serializing)]
    sid: String,
    #[serde(skip_serializing)]
    sts: Option<String>,
}

impl Session {
    /// Rejects wrong origin, malformed Clerk subject/session IDs, or pending sessions.
    pub fn is_permitted(&self, expected_origin: &str) -> bool {
        self.azp == expected_origin
            && self.sub.starts_with("user_")
            && self.sub.len() <= 128
            && self.sid.starts_with("sess_")
            && self.sid.len() <= 128
            && self.sts.as_deref() != Some("pending")
    }

    #[cfg(test)]
    pub fn mock(sub: &str, sid: &str, azp: &str) -> Self {
        Self {
            sub: sub.to_string(),
            azp: azp.to_string(),
            sid: sid.to_string(),
            sts: None,
        }
    }
}

/// Business scope the server resolved for a verified [`Session`] (BR-01).
/// Not deserializable, so it can never be read from a request body or a token.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProfileScope {
    user_id: String,
    profile_id: String,
}

impl ProfileScope {
    /// Call only with IDs returned by the `users.clerk_user_id = sub` lookup.
    /// Missing IDs mean the account has no business yet and are rejected.
    pub fn from_lookup(user_id: &str, profile_id: &str) -> Result<Self, ApiError> {
        if user_id.trim().is_empty() || profile_id.trim().is_empty() {
            return Err(ApiError::forbidden_profile());
        }
        Ok(Self {
            user_id: user_id.to_string(),
            profile_id: profile_id.to_string(),
        })
    }

    pub fn user_id(&self) -> &str {
        &self.user_id
    }

    pub fn profile_id(&self) -> &str {
        &self.profile_id
    }

    /// Cross-profile access must always fail closed.
    pub fn ensure_profile(&self, resource_profile_id: &str) -> Result<(), ApiError> {
        if self.profile_id == resource_profile_id {
            Ok(())
        } else {
            Err(ApiError::forbidden_profile())
        }
    }
}

struct VerifierInner {
    key: DecodingKey,
    rules: Validation,
    origin: String,
}

/// Cheaply cloneable JWT verifier backed by `Arc` so middleware cloning is zero-copy.
#[derive(Clone)]
pub struct Verifier(Arc<VerifierInner>);

impl Verifier {
    pub fn load() -> Result<Self, Box<dyn std::error::Error>> {
        let issuer = env::var("CLERK_ISSUER")?;
        let origin = env::var("APP_ORIGIN")?;
        let pem = env::var("CLERK_JWT_KEY")?;
        Self::new(&issuer, &origin, &pem)
    }

    /// Accepts literal `\n` in the PEM because hosting dashboards store one line.
    pub fn new(issuer: &str, origin: &str, pem: &str) -> Result<Self, Box<dyn std::error::Error>> {
        let pem = pem.replace("\\n", "\n");
        if !issuer.starts_with("https://") || origin.is_empty() || pem.trim().is_empty() {
            return Err("Invalid Clerk auth configuration".into());
        }
        let mut rules = Validation::new(Algorithm::RS256);
        rules.set_issuer(&[issuer]);
        rules.set_required_spec_claims(&["iss", "sub", "exp", "nbf"]);
        rules.validate_nbf = true;
        rules.leeway = 5;
        Ok(Self(Arc::new(VerifierInner {
            key: DecodingKey::from_rsa_pem(pem.as_bytes())?,
            rules,
            origin: origin.to_string(),
        })))
    }
}

pub async fn authorize(
    State(verifier): State<Verifier>,
    mut req: Request,
    next: Next,
) -> Result<Response, ApiError> {
    let token = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 4096)
        .ok_or_else(ApiError::unauthenticated)?;

    let claims = decode::<Session>(token, &verifier.0.key, &verifier.0.rules)
        .map_err(|e| match e.kind() {
            // Reported only after the signature check, so forged tokens stay AUTH_INVALID.
            ErrorKind::ExpiredSignature => ApiError::auth_expired(),
            _ => ApiError::unauthenticated(),
        })?
        .claims;

    if !claims.is_permitted(&verifier.0.origin) {
        return Err(ApiError::unauthenticated());
    }
    req.extensions_mut().insert(claims);
    Ok(next.run(req).await)
}

pub async fn current(Extension(session): Extension<Session>) -> Json<Session> {
    Json(session)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorCode;

    const ORIGIN: &str = "https://invoa.vercel.app";

    #[test]
    fn rejects_wrong_origin_and_pending_session() {
        let mut s = Session::mock("user_mochi", "sess_abc", ORIGIN);
        assert!(s.is_permitted(ORIGIN));
        assert!(!s.is_permitted("https://evil.example"));

        s.sts = Some("pending".into());
        assert!(!s.is_permitted(ORIGIN));
    }

    #[test]
    fn rejects_non_clerk_subject_or_session() {
        assert!(!Session::mock("admin", "sess_abc", ORIGIN).is_permitted(ORIGIN));
        assert!(!Session::mock("user_1", "bad_sid", ORIGIN).is_permitted(ORIGIN));
    }

    #[test]
    fn scope_rejects_other_profiles_and_unlinked_accounts() {
        let scope = ProfileScope::from_lookup("user_owner_mochi", "profile_mochi").unwrap();
        assert!(scope.ensure_profile("profile_mochi").is_ok());
        for other in ["profile_other_shop", "user_owner_mochi", ""] {
            assert_eq!(
                scope.ensure_profile(other).unwrap_err().code,
                ErrorCode::ForbiddenProfile
            );
        }
        assert!(ProfileScope::from_lookup("user_owner_mochi", " ").is_err());
        assert!(ProfileScope::from_lookup("", "profile_mochi").is_err());
    }
}
