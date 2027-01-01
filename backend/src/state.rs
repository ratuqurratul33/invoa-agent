#[derive(Clone)]
pub struct AppState {
    pub pool: Option<sqlx::PgPool>,
}
