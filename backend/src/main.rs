mod config;
mod invoices;
mod reports;
mod transaction;
mod database;
mod errors;
mod handlers;
mod master_data;
mod middleware;
mod models;
mod routes;
mod schemas;
mod services;
mod state;

use config::Config;
use std::net::SocketAddr;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
    let config = Config::from_env()?;
    let pool = database::pool(&config)?;
    if let Some(db) = &pool {
        sqlx::query("SELECT 1")
            .execute(db)
            .await
            .map_err(|_| "PostgreSQL tidak dapat dihubungi")?;
    } else {
        tracing::warn!("DATABASE_URL kosong, hanya health check lokal");
    }
    let verifier = config.verifier()?;
    let app = routes::router(config.origins, state::AppState { pool, verifier });

    let address = SocketAddr::from(([0, 0, 0, 0], config.server_port));
    let listener = tokio::net::TcpListener::bind(address).await?;
    tracing::info!(%address, "INVOA backend berjalan");
    axum::serve(listener, app).await?;
    Ok(())
}
