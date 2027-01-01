use sqlx::{PgPool, postgres::PgPoolOptions};
use std::{env, fs};

/// A migrated and seeded database with a second, empty profile.
pub async fn database() -> PgPool {
    let url = env::var("TEST_DB").expect("Set TEST_DB to a disposable PostgreSQL server");
    let admin = PgPool::connect(&url).await.unwrap();
    let name: String =
        sqlx::query_scalar("SELECT 'agent_test_' || replace(gen_random_uuid()::text, '-', '')")
            .fetch_one(&admin)
            .await
            .unwrap();
    sqlx::query(&format!("CREATE DATABASE {name}"))
        .execute(&admin)
        .await
        .unwrap();
    let pool = PgPoolOptions::new()
        .max_connections(12)
        .connect(&format!("{}/{name}", url.rsplit_once('/').unwrap().0))
        .await
        .unwrap();
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../data-hpp");
    let mut files: Vec<_> = fs::read_dir(format!("{dir}/migrations"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    files.sort();
    files.push(format!("{dir}/seed/0001_mochi_hipud_seed.sql").into());
    for file in files {
        sqlx::raw_sql(&fs::read_to_string(&file).unwrap())
            .execute(&pool)
            .await
            .unwrap_or_else(|e| panic!("{}: {e}", file.display()));
    }
    sqlx::raw_sql(
        "UPDATE users SET clerk_user_id = 'user_clerkMochi' WHERE id = 'user_owner_mochi';
         INSERT INTO users (id, email, display_name, clerk_user_id) VALUES
             ('u_other', 'other@example.test', 'Lain', 'user_clerkOther'),
             ('u_empty', 'empty@example.test', 'Kosong', 'user_clerkEmpty');
         INSERT INTO business_profiles (id, owner_user_id, name)
             VALUES ('profile_other', 'u_other', 'Toko Lain');",
    )
    .execute(&pool)
    .await
    .unwrap();
    pool
}
