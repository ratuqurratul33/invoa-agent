use super::*;
use serde_json::Number;
use time::{format_description::well_known::Rfc3339, OffsetDateTime, UtcOffset};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Item {
    pub menu_id: String,
    pub quantity: i64,
    pub unit_price_rp: i64,
    pub price_version: i32,
    pub discount_source: String,
    pub campaign_id: Option<String>,
    pub discount_rp: i64,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Tax {
    enabled: bool,
    rate_pct: Option<Number>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Sale {
    pub customer_id: String,
    issued_at: Option<String>,
    due_at: Option<String>,
    pub items: Vec<Item>,
    tax: Option<Tax>,
    cash_account_id: Option<String>,
    payment_method: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Pay {
    pub cash_account_id: String,
    pub payment_method: String,
    pub paid_at: String,
}

pub(crate) enum Command {
    Sale(Box<Sale>, Option<Pay>, String, String, Totals),
    Pay(Pay),
    Issue,
    Cancel,
    Deliver,
}
pub(crate) struct Totals {
    pub subtotal: i64,
    pub discount: i64,
    pub rate: i64,
    pub tax: i64,
    pub total: i64,
}
fn date(s: &str) -> Result<String, Error> {
    let value = OffsetDateTime::parse(s, &Rfc3339).map_err(|_| invalid())?;
    Ok(value
        .to_offset(UtcOffset::from_hms(7, 0, 0).unwrap())
        .date()
        .to_string())
}
fn rate(t: &Option<Tax>) -> Result<i64, Error> {
    let Some(t) = t else { return Ok(0) };
    let Some(n) = &t.rate_pct else {
        return if t.enabled { Err(invalid()) } else { Ok(0) };
    };
    let s = n.to_string();
    let (a, b) = s.split_once('.').unwrap_or((&s, ""));
    if !s.bytes().all(|b| b.is_ascii_digit() || b == b'.') || a.len() > 3 || b.len() > 2 {
        return Err(invalid());
    }
    let r = format!("{a}{b:0<2}")
        .parse::<i64>()
        .map_err(|_| invalid())?;
    if r > 10000 || (!t.enabled && r != 0) {
        return Err(invalid());
    }
    Ok(r)
}
pub(super) fn with_default(s: &mut Sale, rate: Number) -> Result<Totals, Error> {
    s.tax = Some(Tax {
        enabled: true,
        rate_pct: Some(rate),
    });
    totals(s)
}
impl Sale {
    pub(super) fn needs_default(&self) -> bool {
        self.tax.is_none()
    }
}
fn totals(s: &Sale) -> Result<Totals, Error> {
    if s.items.is_empty() || s.customer_id.is_empty() {
        return Err(invalid());
    }
    let (mut subtotal, mut discount) = (0i64, 0i64);
    for l in &s.items {
        if l.menu_id.is_empty()
            || l.quantity < 1
            || l.quantity > 99_999_999_999
            || l.price_version < 1
            || l.unit_price_rp < 1
            || !(0..=l.unit_price_rp).contains(&l.discount_rp)
        {
            return Err(invalid());
        }
        match (&*l.discount_source, &l.campaign_id) {
            ("none", None) if l.discount_rp == 0 => {}
            ("manual", None) => {}
            ("campaign", Some(id)) if !id.is_empty() => {}
            _ => return Err(invalid()),
        }
        subtotal = subtotal
            .checked_add(
                l.quantity
                    .checked_mul(l.unit_price_rp)
                    .ok_or_else(invalid)?,
            )
            .ok_or_else(invalid)?;
        discount += l.quantity * l.discount_rp;
    }
    let rate = rate(&s.tax)?;
    let base = subtotal - discount;
    let tax = ((i128::from(base) * i128::from(rate) + 5000) / 10000) as i64;
    let total = base
        .checked_add(tax)
        .filter(|v| *v > 0)
        .ok_or_else(invalid)?;
    Ok(Totals {
        subtotal,
        discount,
        rate,
        tax,
        total,
    })
}
fn payment(p: Pay) -> Result<Pay, Error> {
    if p.cash_account_id.is_empty()
        || !matches!(p.payment_method.as_str(), "TUNAI" | "TRANSFER" | "EWALLET")
    {
        return Err(invalid());
    }
    date(&p.paid_at)?;
    Ok(p)
}
pub(crate) fn parse(resource: &str, v: &Value) -> Result<Command, Error> {
    let empty = v.as_object().is_some_and(|o| o.is_empty());
    match resource {
        "invoices/{id}/issue" if empty => Ok(Command::Issue),
        "invoices/{id}/cancel" if empty => Ok(Command::Cancel),
        "invoices/{id}/deliver" if empty => Ok(Command::Deliver),
        "invoices/{id}/payment" => Ok(Command::Pay(payment(
            serde_json::from_value(v.clone()).map_err(|_| invalid())?,
        )?)),
        "invoices" | "invoices/drafts" | "invoices/cash-sale" => {
            let mut s: Sale = serde_json::from_value(v.clone()).map_err(|_| invalid())?;
            let now = OffsetDateTime::now_utc()
                .format(&Rfc3339)
                .map_err(|_| invalid())?;
            let at = s.issued_at.take().unwrap_or(now);
            let issue = date(&at)?;
            let cash = resource == "invoices/cash-sale";
            let due = if cash {
                issue.clone()
            } else {
                date(s.due_at.as_deref().ok_or_else(invalid)?)?
            };
            if due < issue {
                return Err(invalid());
            }
            let pay = match (cash, s.cash_account_id.take(), s.payment_method.take()) {
                (true, Some(cash_account_id), Some(payment_method)) => Some(payment(Pay {
                    cash_account_id,
                    payment_method,
                    paid_at: at,
                })?),
                (false, None, None) => None,
                _ => return Err(invalid()),
            };
            let t = totals(&s)?;
            Ok(Command::Sale(Box::new(s), pay, issue, due, t))
        }
        _ => Err(invalid()),
    }
}
