use crate::invoices::pdf::{dark, document, line, money, right, text, wrap};
use pdf_writer::Content;
use serde_json::Value;

const TOTALS: [(&str, &str); 6] = [
    ("Saldo awal", "opening_balance_rp"),
    ("Saldo awal akun baru", "new_account_balance_rp"),
    ("Kas masuk", "cash_in_rp"),
    ("Kas keluar", "cash_out_rp"),
    ("Arus kas bersih", "net_cash_flow_rp"),
    ("Saldo akhir", "closing_balance_rp"),
];

fn cell(s: &str) -> String {
    let clean = s.replace(['\r', '\n', '\t', '\0'], " ");
    let first = clean.trim_start_matches(|c: char| {
        c.is_whitespace() || c.is_control() || c == '\u{feff}' || c == '\u{200b}'
    });
    let guard = if first.starts_with(['=', '+', '-', '@', '＝', '＋', '－', '＠']) {
        "'"
    } else {
        ""
    };
    format!("\"{guard}{}\"", clean.replace('"', "\"\""))
}
fn field<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or_default()
}
pub(super) fn csv(v: &Value) -> Vec<u8> {
    let mut out = String::from("\u{feff}");
    for (label, key) in [
        ("Usaha", "business_name"),
        ("Akun", "account_name"),
        ("Dari", "start_date"),
        ("Sampai", "end_date"),
        ("Dibuat", "updated_at"),
    ] {
        out.push_str(&format!("{label},{}\r\n", cell(field(v, key))));
    }
    for (label, key) in TOTALS {
        out.push_str(&format!("{label},{}\r\n", v[key]));
    }
    out.push_str("\r\nTanggal,Akun,Arah,Nominal,Keterangan,Sumber\r\n");
    for row in v["items"].as_array().into_iter().flatten() {
        let cols = [
            "date",
            "account_name",
            "direction",
            "amount_rp",
            "label",
            "source",
        ]
        .map(|k| {
            if k == "amount_rp" {
                row[k].to_string()
            } else {
                cell(field(row, k))
            }
        });
        out.push_str(&cols.join(","));
        out.push_str("\r\n");
    }
    out.into_bytes()
}
fn heading(v: &Value) -> Content {
    let mut c = Content::new();
    dark(&mut c);
    text(
        &mut c,
        36.,
        48.,
        18.,
        true,
        "INVOA    /    Laporan Arus Kas",
    );
    text(
        &mut c,
        36.,
        73.,
        10.,
        true,
        &field(v, "business_name")
            .chars()
            .take(52)
            .collect::<String>(),
    );
    text(
        &mut c,
        36.,
        91.,
        9.,
        false,
        &format!(
            "{}  s.d.  {}    |    {}",
            field(v, "start_date"),
            field(v, "end_date"),
            field(v, "account_name")
                .chars()
                .take(30)
                .collect::<String>()
        ),
    );
    text(
        &mut c,
        36.,
        108.,
        8.,
        false,
        &format!("Dibuat: {}", field(v, "updated_at")),
    );
    line(&mut c, 36., 120., 523.);
    for (i, (title, k)) in TOTALS.iter().enumerate() {
        let y = 140. + i as f32 * 14.;
        let n = v[k].as_i64().expect("integer rupiah");
        let sign = if n < 0 { "-" } else { "" };
        text(&mut c, 36., y, 10., i == 5, title);
        right(
            &mut c,
            555.,
            y,
            200.,
            &format!("{sign}Rp {}", money(n.saturating_abs())),
            i == 5,
        );
    }
    line(&mut c, 36., 220., 523.);
    for (x, label) in [
        (36., "Tanggal"),
        (112., "Akun / Keterangan"),
        (360., "Masuk (Rp)"),
        (492., "Keluar (Rp)"),
    ] {
        text(&mut c, x, 239., 9., true, label);
    }
    line(&mut c, 36., 248., 523.);
    c
}
pub(super) fn pdf(v: &Value) -> Vec<u8> {
    let mut pages = Vec::new();
    let mut c = heading(v);
    let mut y = 266.;
    let rows = v["items"].as_array().unwrap();
    if rows.is_empty() {
        text(
            &mut c,
            36.,
            y,
            10.,
            false,
            "Belum ada mutasi pada periode ini.",
        );
    }
    for r in rows {
        let desc = format!(
            "{} / {} ({})",
            field(r, "account_name"),
            field(r, "label"),
            field(r, "source")
        );
        for (i, s) in wrap(&desc, 29).iter().enumerate() {
            if y > 765. {
                pages.push(c);
                c = heading(v);
                y = 266.;
            }
            if i == 0 {
                text(&mut c, 36., y, 9., false, field(r, "date"));
                let x = if r["direction"] == "in" { 412. } else { 555. };
                right(
                    &mut c,
                    x,
                    y,
                    99.,
                    &money(r["amount_rp"].as_i64().unwrap()),
                    false,
                );
            }
            text(&mut c, 112., y, 8., false, s);
            y += 12.;
        }
        line(&mut c, 36., y - 4., 523.);
        y += 10.;
    }
    pages.push(c);
    document(pages, "INVOA   /   Arus kas")
}

#[test]
fn csv_text_is_inert() {
    for s in ["=1+2", " +SUM(A1)", "-2+1", "\t@x", "\u{feff}=1", "\r\n=1"] {
        assert!(cell(s).starts_with("\"'"));
    }
    assert_eq!(cell("a,\"b\""), "\"a,\"\"b\"\"\"");
}
