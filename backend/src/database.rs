use crate::config::Config;
use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

pub fn pool(config: &Config) -> Result<Option<PgPool>, &'static str> {
    config
        .database_url
        .as_deref()
        .map(|url| {
            PgPoolOptions::new()
                .max_connections(config.max_connections)
                .acquire_timeout(Duration::from_secs(5))
                .connect_lazy(url)
                .map_err(|_| "DATABASE_URL invalid")
        })
        .transpose()
}
