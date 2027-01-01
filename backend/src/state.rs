#[derive(Clone)]
pub struct AppState {
    pub verifier: Option<invoa_agent_security::auth::Verifier>,
    pub pool: Option<sqlx::PgPool>,
}
