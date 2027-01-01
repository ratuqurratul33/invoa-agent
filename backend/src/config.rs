use axum::http::{HeaderValue, Uri};

pub struct Config {
    pub server_port: u16,
    pub database_url: Option<String>,
    pub max_connections: u32,
    pub origins: Vec<HeaderValue>,
}

impl Config {
    pub fn verifier(
        &self,
    ) -> Result<Option<invoa_agent_security::auth::Verifier>, Box<dyn std::error::Error>> {
        let configured = |name| std::env::var(name).is_ok_and(|s| !s.trim().is_empty());
        if !configured("CLERK_ISSUER") && !configured("CLERK_JWT_KEY") {
            return Ok(None);
        }
        let app_origin = origin(&std::env::var("APP_ORIGIN")?)?;
        if !self.origins.contains(&app_origin) {
            return Err("APP_ORIGIN harus terdaftar di CORS_ALLOWED_ORIGINS".into());
        }
        Ok(Some(invoa_agent_security::auth::Verifier::load()?))
    }
    pub fn from_env() -> Result<Self, &'static str> {
        let port = std::env::var("SERVER_PORT").unwrap_or_else(|_| "8080".into());
        let max = std::env::var("DATABASE_MAX_CONNECTIONS").unwrap_or_else(|_| "5".into());
        let origins = std::env::var("CORS_ALLOWED_ORIGINS")
            .unwrap_or_else(|_| "http://localhost:5173".into());
        Ok(Self {
            server_port: port
                .parse::<u16>()
                .ok()
                .filter(|p| *p > 0)
                .ok_or("SERVER_PORT invalid")?,
            database_url: std::env::var("DATABASE_URL")
                .ok()
                .filter(|s| !s.trim().is_empty()),
            max_connections: max
                .parse::<u32>()
                .ok()
                .filter(|v| *v > 0)
                .ok_or("DATABASE_MAX_CONNECTIONS invalid")?,
            origins: origins
                .split(',')
                .map(|s| origin(s.trim()))
                .collect::<Result<_, _>>()?,
        })
    }
}

fn origin(value: &str) -> Result<HeaderValue, &'static str> {
    let invalid = "CORS_ALLOWED_ORIGINS invalid";
    let uri: Uri = value.parse().map_err(|_| invalid)?;
    let scheme = uri.scheme_str().ok_or(invalid)?;
    let host = uri.authority().ok_or(invalid)?;
    if !matches!(scheme, "http" | "https")
        || value != format!("{scheme}://{host}")
        || value.contains(['@', '*'])
    {
        return Err(invalid);
    }
    HeaderValue::from_str(value).map_err(|_| invalid)
}

#[test]
fn restrict_origins() {
    assert!(origin("http://localhost:5173").is_ok());
    assert!(origin("*").is_err());
    assert!(origin("https://example.org/path").is_err());
}
