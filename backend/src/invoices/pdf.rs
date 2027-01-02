use pdf_writer::{Content, Finish, Name, Pdf, Rect, Ref, Str};
use serde_json::Value;
use time::{Date, Month};

pub(crate) fn money(n: i64) -> String {
    let s = n.to_string();
    let mut result = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i).is_multiple_of(3) {
            result.push('.')
        }
        result.push(c)
    }
    result
}
fn field<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or("")
}
fn amount(v: &Value, k: &str) -> i64 {
    v[k].as_i64().unwrap_or_default()
}
fn day(s: &str) -> Option<Date> {
    let mut parts = s.split('-');
    Date::from_calendar_date(
        parts.next()?.parse().ok()?,
        Month::try_from(parts.next()?.parse::<u8>().ok()?).ok()?,
        parts.next()?.parse().ok()?,
    )
    .ok()
}
fn label(d: Date) -> String {
    let month = [
        "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
    ][d.month() as usize - 1];
    let weekday = [
        "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu",
    ][d.weekday().number_days_from_monday() as usize];
    format!("{} {:02} {}", weekday, d.day(), month)
}
fn name(number: &str, date: &str, receipt: bool) -> String {
    let clean: String = number
        .chars()
        .take(80)
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let mut parts = clean.rsplitn(3, '_');
    let seq = parts.next().unwrap_or("");
    let ym = parts.next().unwrap_or("");
    let prefix = parts.next().unwrap_or("");
    let short = if ym.len() == 6 && ym.bytes().all(|b| b.is_ascii_digit()) {
        format!("{prefix}_{}_{seq}", &ym[..4])
    } else {
        clean
    };
    let kind = if receipt { "KWT" } else { "INV_SAL" };
    let short = if receipt {
        short.strip_prefix("KWT_").unwrap_or(&short)
    } else {
        &short
    };
    let suffix = day(date).map(label).unwrap_or_default();
    format!("{kind}_{short}_{suffix}.pdf")
}
pub(crate) fn line(c: &mut Content, x: f32, y: f32, w: f32) {
    c.set_fill_rgb(0.77, 0.81, 0.84)
        .rect(x, 842. - y, w, 0.65)
        .fill_nonzero();
    dark(c);
}
pub(crate) fn text(c: &mut Content, x: f32, y: f32, size: f32, bold: bool, s: &str) {
    let bytes: Vec<u8> = s
        .chars()
        .map(|ch| {
            if ch.is_ascii_graphic() {
                ch as u8
            } else if ch.is_whitespace() {
                b' '
            } else {
                b'?'
            }
        })
        .collect();
    c.begin_text()
        .set_font(if bold { Name(b"B") } else { Name(b"R") }, size)
        .next_line(x, 842. - y)
        .show(Str(&bytes))
        .end_text();
}
pub(crate) fn dark(c: &mut Content) {
    c.set_fill_rgb(0.13, 0.19, 0.26);
}
pub(crate) fn right(c: &mut Content, x: f32, y: f32, w: f32, s: &str, bold: bool) {
    let units: f32 = s
        .chars()
        .map(|a| match a {
            ' ' | '.' | ',' | ':' => 0.278,
            '0'..='9' => 0.556,
            _ => 0.64,
        })
        .sum();
    let size = 9.5f32.min(w / units.max(1.));
    text(c, x - units * size, y, size, bold, s);
}
pub(crate) fn wrap(s: &str, width: usize) -> Vec<String> {
    let mut lines = vec![];
    let mut line = String::new();
    for word in s.split_whitespace() {
        if !line.is_empty() && line.chars().count() + word.chars().count() >= width {
            lines.push(std::mem::take(&mut line));
        }
        if !line.is_empty() {
            line.push(' ')
        }
        for ch in word.chars() {
            if line.chars().count() == width {
                lines.push(std::mem::take(&mut line));
            }
            line.push(ch)
        }
    }
    if !line.is_empty() {
        lines.push(line)
    }
    lines
}
fn party(c: &mut Content, x: f32, title: &str, name: &str, address: &str, phone: &str) -> f32 {
    dark(c);
    text(c, x, 154., 10., true, title);
    line(c, x, 163., 243.);
    let mut y = 181.;
    for s in wrap(name, 29) {
        text(c, x, y, 10., true, &s);
        y += 13.;
    }
    for s in wrap(address, 33).into_iter().chain(wrap(phone, 33)) {
        text(c, x, y, 8.5, false, &s);
        y += 11.;
    }
    y
}
fn heading(v: &Value, receipt: bool) -> (Content, f32) {
    let mut c = Content::new();
    c.set_fill_rgb(0.11, 0.32, 0.70);
    text(&mut c, 36., 55., 18., true, "INVOA");
    text(
        &mut c,
        361.,
        55.,
        21.,
        false,
        if receipt { "Kwitansi" } else { "Invoice" },
    );
    dark(&mut c);
    text(
        &mut c,
        36.,
        77.,
        10.,
        true,
        match field(v, "status") {
            "draft" => "DRAFT",
            "cancelled" => "DIBATALKAN",
            "paid" => "LUNAS",
            _ => "BELUM DIBAYAR",
        },
    );
    let meta = if receipt {
        [
            ("Nomor", "receipt_number"),
            ("Invoice", "number"),
            ("Dibayar", "paid_date"),
            ("Metode", "payment_method"),
        ]
    } else {
        [
            ("Referensi", "number"),
            ("Tanggal", "date"),
            ("Jatuh tempo", "due_date"),
            ("", ""),
        ]
    };
    for (i, (key, k)) in meta.iter().enumerate() {
        let y = 76. + i as f32 * 14.;
        text(&mut c, 309., y, 9., true, key);
        let raw = field(v, k);
        let formatted = day(raw)
            .map(|d| format!("{:02}/{:02}/{}", d.day(), d.month() as u8, d.year()))
            .unwrap_or_else(|| raw.to_owned());
        right(&mut c, 559., y, 175., &formatted, false)
    }
    let a = party(
        &mut c,
        36.,
        "Informasi usaha",
        field(v, "business_name"),
        field(v, "business_address"),
        field(v, "business_phone"),
    );
    let b = party(
        &mut c,
        315.,
        if receipt {
            "Diterima dari"
        } else {
            "Tagihan untuk"
        },
        field(v, "customer_name"),
        field(v, "customer_address"),
        field(v, "customer_phone"),
    );
    let y = a.max(b) + 17.;
    c.set_fill_rgb(0.16, 0.22, 0.29)
        .rect(36., 842. - y - 25., 523., 25.)
        .fill_nonzero();
    c.set_fill_rgb(1., 1., 1.);
    for (x, s) in [
        (45., "Produk"),
        (229., "Jumlah"),
        (298., "Harga (Rp)"),
        (397., "Diskon (Rp)"),
        (499., "Total (Rp)"),
    ] {
        text(&mut c, x, y + 16., 9., true, s)
    }
    (c, y + 25.)
}
pub(super) fn render(v: &Value, receipt: bool) -> (String, Vec<u8>) {
    let date = field(v, if receipt { "paid_date" } else { "date" });
    let number = field(v, if receipt { "receipt_number" } else { "number" });
    let mut pages = Vec::new();
    let (mut c, mut y) = heading(v, receipt);
    for (index, l) in v["lines"].as_array().into_iter().flatten().enumerate() {
        let lines = wrap(field(l, "name"), 23);
        let height = 16. + lines.len().max(1) as f32 * 12.;
        if y + height > 758. {
            pages.push(c);
            (c, y) = heading(v, receipt);
        }
        if index % 2 == 0 {
            c.set_fill_rgb(0.95, 0.96, 0.97)
                .rect(36., 842. - y - height, 523., height)
                .fill_nonzero();
        }
        dark(&mut c);
        for (j, s) in lines.iter().enumerate() {
            text(&mut c, 45., y + 17. + 12. * j as f32, 9., false, s)
        }
        right(&mut c, 260., y + 17., 52., &l["qty"].to_string(), false);
        for (x, key) in [
            (345., "unit_price_rp"),
            (447., "discount_amount_rp"),
            (548., "line_total_rp"),
        ] {
            right(&mut c, x, y + 17., 81., &money(amount(l, key)), false)
        }
        y += height;
        line(&mut c, 36., y, 523.);
    }
    if y > 632. {
        pages.push(c);
        (c, y) = heading(v, receipt);
    }
    y += 24.;
    let total = amount(v, "total_rp");
    for (title, value) in [
        ("Subtotal", amount(v, "subtotal_rp")),
        ("Diskon", amount(v, "discount_total_rp")),
        ("Pajak", amount(v, "tax_rp")),
        ("Total", total),
        (
            if receipt {
                "Telah diterima"
            } else {
                "Sisa tagihan"
            },
            if receipt || field(v, "status") == "unpaid" {
                total
            } else {
                0
            },
        ),
    ] {
        let strong = matches!(title, "Sisa tagihan" | "Telah diterima" | "Total");
        dark(&mut c);
        text(&mut c, 291., y, 10., strong, title);
        right(
            &mut c,
            549.,
            y,
            142.,
            &format!("Rp {}", money(value)),
            strong,
        );
        line(&mut c, 291., y + 7., 268.);
        y += 23.;
    }
    pages.push(c);
    (
        name(number, date, receipt),
        document(pages, "INVOA   /   Dokumen penjualan"),
    )
}

pub(crate) fn document(pages: Vec<Content>, footer: &str) -> Vec<u8> {
    let mut pdf = Pdf::new();
    pdf.catalog(Ref::new(1)).pages(Ref::new(2));
    pdf.type1_font(Ref::new(3)).base_font(Name(b"Helvetica"));
    pdf.type1_font(Ref::new(4))
        .base_font(Name(b"Helvetica-Bold"));
    let n = pages.len() as i32;
    pdf.pages(Ref::new(2))
        .kids((0..n).map(|i| Ref::new(5 + 2 * i)))
        .count(n);
    for (i, mut page) in pages.into_iter().enumerate() {
        let id = 5 + i as i32 * 2;
        dark(&mut page);
        line(&mut page, 36., 788., 523.);
        text(&mut page, 36., 806., 8., false, footer);
        text(
            &mut page,
            488.,
            806.,
            8.,
            false,
            &format!("Hal. {} / {n}", i + 1),
        );
        let mut p = pdf.page(Ref::new(id));
        p.parent(Ref::new(2))
            .media_box(Rect::new(0., 0., 595., 842.))
            .contents(Ref::new(id + 1));
        p.resources()
            .fonts()
            .pair(Name(b"R"), Ref::new(3))
            .pair(Name(b"B"), Ref::new(4));
        p.finish();
        pdf.stream(Ref::new(id + 1), &page.finish());
    }
    pdf.finish()
}
#[test]
fn synthetic_documents() {
    let mut v = serde_json::json!({"number":"INV-202612-0053","receipt_number":"KWT-202612-0019","date":"2026-12-12","paid_date":"2026-12-12","due_date":"2026-12-14","status":"unpaid","business_name":"Dapur Melati","business_address":"Jl. Melati 18, Bogor","customer_name":"Kedai Nusa","customer_address":"Jl. Kenari 12, Bandung","payment_method":"TRANSFER","subtotal_rp":180000,"discount_total_rp":10000,"tax_rp":18700,"total_rp":188700,"lines":[{"name":"Mochi cokelat","qty":10,"unit_price_rp":12000,"discount_amount_rp":10000,"line_total_rp":110000},{"name":"Es kopi susu","qty":4,"unit_price_rp":15000,"discount_amount_rp":0,"line_total_rp":60000}]});
    for receipt in [false, true] {
        if receipt {
            v["status"] = serde_json::json!("paid");
        }
        let (filename, bytes) = render(&v, receipt);
        if !receipt {
            assert_eq!(filename, "INV_SAL_INV_2026_0053_Sabtu 12 Des.pdf");
        }
        assert!(bytes.starts_with(b"%PDF"));
        if let Some(dir) = std::env::var_os("INVOA_SAMPLE_DIR") {
            std::fs::write(std::path::PathBuf::from(dir).join(filename), bytes).unwrap();
        }
    }
}
