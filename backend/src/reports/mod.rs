mod export;
use crate::{
    errors::{self, Failure},
    master_data::success,
    state::AppState,
};
use axum::{
    extract::{rejection::QueryRejection, MatchedPath, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Extension, Router,
};
use invoa_agent_security::auth::ProfileScope;
use serde::Deserialize;
use serde_json::{json, Value};
use time::{Date, OffsetDateTime, UtcOffset};
use uuid::Uuid;

const SUMMARY: &str = "/api/v1/dashboard/summary";
const CASH: &str = "/api/v1/reports/cash-flow";
const EXPORT: &str = "/api/v1/reports/cash-flow/export";
const ALERTS: &str = "/api/v1/notifications";

pub fn router() -> Router<AppState> {
    Router::new()
        .route(SUMMARY, get(read))
        .route(CASH, get(read))
        .route(EXPORT, get(read))
        .route(ALERTS, get(read))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Filter {
    start_date: Option<String>,
    end_date: Option<String>,
    cash_account_id: Option<String>,
    format: Option<String>,
}
impl Filter {
    fn period(&self, today: Date) -> Option<(String, String)> {
        let fmt = time::format_description::parse_borrowed::<2>("[year]-[month]-[day]").ok()?;
        let parse = |s: &str| {
            Date::parse(s, &fmt)
                .ok()
                .filter(|d| d.year() > 0 && s.len() == 10)
        };
        let end = match &self.end_date {
            Some(v) => parse(v)?,
            None => today,
        };
        let start = match &self.start_date {
            Some(v) => parse(v)?,
            None => end.replace_day(1).ok()?,
        };
        (start <= end).then(|| (start.to_string(), end.to_string()))
    }
}

async fn read(
    State(state): State<AppState>,
    Extension(id): Extension<Uuid>,
    Extension(scope): Extension<ProfileScope>,
    path: MatchedPath,
    query: Result<Query<Filter>, QueryRejection>,
) -> Result<Response, Failure> {
    let invalid = || {
        errors::failure(
            id,
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Periksa periode, akun kas dan format laporan.",
        )
    };
    let Query(q) = query.map_err(|_| invalid())?;
    let route = path.as_str();
    if (route == EXPORT && !matches!(q.format.as_deref(), Some("csv" | "pdf")))
        || (route != EXPORT && q.format.is_some())
        || (route == ALERTS && (q.start_date.is_some() || q.end_date.is_some()))
        || q.cash_account_id.as_ref().is_some_and(|a| {
            !matches!(route, CASH | EXPORT) || a.trim().is_empty() || a.contains('\0')
        })
    {
        return Err(invalid());
    }
    let today = OffsetDateTime::now_utc()
        .to_offset(UtcOffset::from_hms(7, 0, 0).unwrap())
        .date();
    let (start, end) = q.period(today).ok_or_else(invalid)?;
    let pool = state.pool.as_ref().ok_or_else(|| errors::pending(id))?;
    let sql = match route {
        ALERTS => include_str!("notifications.sql"),
        SUMMARY => include_str!("summary.sql"),
        _ => include_str!("cash.sql"),
    };
    let mut stmt = sqlx::query_scalar::<_, Value>(sql).bind(scope.profile_id());
    if route != ALERTS {
        stmt = stmt.bind(&start).bind(&end);
    }
    if matches!(route, CASH | EXPORT) {
        stmt = stmt.bind(q.cash_account_id);
    }
    let data = stmt
        .fetch_one(pool)
        .await
        .map_err(|e| errors::database(id, e))?;
    let mut response = if let Some(format) = q.format {
        let pdf = format == "pdf";
        let mime = if pdf {
            "application/pdf"
        } else {
            "text/csv; charset=utf-8"
        };
        let bytes = tokio::task::spawn_blocking(move || {
            if pdf {
                export::pdf(&data)
            } else {
                export::csv(&data)
            }
        })
        .await
        .map_err(|_| errors::pending(id))?;
        (
            [
                (header::CONTENT_TYPE, mime.to_string()),
                (
                    header::CONTENT_DISPOSITION,
                    format!("attachment; filename=\"INVOA_Kas_{start}_{end}.{format}\""),
                ),
            ],
            bytes,
        )
            .into_response()
    } else {
        success(
            id,
            if route == ALERTS {
                json!({"items":data})
            } else {
                data
            },
        )
        .into_response()
    };
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("private, no-store"),
    );
    Ok(response)
}

#[test]
fn month_to_date() {
    let today = Date::from_calendar_date(2028, time::Month::February, 29).unwrap();
    let q: Filter = serde_json::from_value(json!({})).unwrap();
    assert_eq!(
        q.period(today),
        Some(("2028-02-01".into(), "2028-02-29".into()))
    );
}
