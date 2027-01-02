import test from "node:test";
import assert from "node:assert/strict";
import { connect } from "./src/data/backend.ts";

import { readFile } from "node:fs/promises";
import { readHpp } from "./src/data/hpp.ts";
import { agent } from "./src/data/agent.ts";
import { loadSnapshot, readCashReport, invoiceStatus } from "./src/data/snapshot.ts";
import { previewCsv, confirmCsv, scan } from "./src/data/imports.ts";
import { createPanel } from "../modules/frontend-integration/src/panel.ts";

test("payment after a lost response reuses the same request and key, even on double click", async () => {
  const calls = [];
  const api = connect({
    baseUrl: "https://example.test",
    getToken: async () => "test",
    fetchImpl: async (url, init) => {
      calls.push([url, init.headers.get("Idempotency-Key"), init.body]);
      if (calls.length === 1) throw Error("lost");
      return Response.json({
        success: true,
        data: { invoice_id: "A/B", status: "LUNAS", receipt_id: "r" },
      });
    },
  });
  const pay = () => api.pay("A/B", "cash", "TUNAI");
  const first = pay();
  await assert.rejects(pay(), { code: "DUPLICATE_REQUEST" });
  await assert.rejects(first, { code: "NETWORK" });
  await pay();
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], "https://example.test/api/v1/invoices/A%2FB/payment");
  assert.ok(calls[0][1]);
  assert.deepEqual(calls[0], calls[1]);
});
const client = (handler) =>
  connect({ baseUrl: "https://example.test", getToken: async () => "test", fetchImpl: handler });
const ok = (data) => Response.json({ success: true, data });
test("HPP approval sends only the reviewed ingredient version, never a client price", async () => {
  const calls = [];
  const api = client((url, init) => {
    calls.push({ url, init });
    return ok({ ingredient_id: "ing_001", price_version: 3 });
  });
  await assert.rejects(api.approveBasePrice(undefined, "ing_001", 2), { code: "CONFLICT_VERSION" });
  await assert.rejects(api.approveBasePrice("menu_001", "ing_001"), { code: "CONFLICT_VERSION" });
  await api.approveBasePrice("menu_001", "ing_001", 2);
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, "https://example.test/api/v1/menus/menu_001/hpp-approval");
  assert.equal(init.method, "POST");
  assert.ok(init.headers.get("Idempotency-Key"));
  assert.deepEqual(JSON.parse(init.body), {
    approval_type: "base_price",
    ingredient_id: "ing_001",
    expected_version: 2,
  });
});
test("menu details match the Rust HPP contract for active, simulated and discounted prices", async () => {
  const spec = await readFile(
    "../modules/hpp-calculator/contracts/hpp-calculator-contract.md",
    "utf8",
  );
  const report = JSON.parse(spec.split("## 4.")[1].split("```json")[1].split("```")[0]);
  const result = await readHpp(
    client(() => ok(report)),
    report.menu_id,
    new AbortController().signal,
  );
  assert.deepEqual(
    [
      result.active.hppPerPortionRp,
      result.simulated.hppPerPortionRp,
      result.discountedActive.sellingPriceRp,
    ],
    [6300, 6550, 18000],
  );
});
test("a different profile stops business reads", async () => {
  const calls = [];
  const api = client((url) => {
    calls.push(url);
    return ok(
      url.endsWith("/session")
        ? { profile_id: "a" }
        : { id: "b", name: "Other", owner_name: "Owner", currency: "IDR" },
    );
  });
  await assert.rejects(loadSnapshot(api, new AbortController().signal, false), /Profile mismatch/);
  assert.equal(calls.length, 2);
});
test("agent handles the API purchase example and never retries a 403", async () => {
  const spec = await readFile("../docs/requirements/api-requirements.md", "utf8");
  const example = JSON.parse(
    spec
      .split("### Contoh draft Agent")[1]
      .split("Response:")[1]
      .split("```json")[1]
      .split("```")[0],
  );
  let calls = 0;
  const panel = createPanel(
    agent(
      client(() => (++calls === 1 ? Response.json(example) : new Response(null, { status: 403 }))),
    ),
    async () => assert.fail(),
  );
  await panel.start("beli gula");
  assert.equal(panel.read().draft.amount_rp, 175000);
  await panel.onApprove(panel.read().draft);
  assert.equal(panel.read().error.code, "FORBIDDEN_PROFILE");
  await panel.onRetry();
  assert.equal(calls, 2);
});
test("CSV confirms only reviewed server ID and version, excluding customer cells", async () => {
  const fixture = JSON.parse(
    await readFile("../modules/ocr-csv/contracts/ocr-csv-contract.json", "utf8"),
  ).csv_invoice_preview_example;
  // The contract displays one example row from a longer batch.
  fixture.summary = { valid: 1, duplicate: 0, error: 0 };
  let request;
  const api = client((url, init) => {
    if (url.endsWith("/preview")) return ok(fixture);
    request = init;
    return ok({ batch_id: fixture.batch_id, status: "confirmed" });
  });
  const file = new File(["data"], "invoice.csv");
  await assert.rejects(previewCsv(api, file, "invoice", "other"), /profil/);
  const preview = await previewCsv(api, file, "invoice", fixture.profile_id);
  assert.equal(request, undefined);
  await confirmCsv(api, preview);
  assert.deepEqual(JSON.parse(request.body), { batch_id: "batch_inv_01", expected_version: 1 });
  assert.equal(request.headers.get("Idempotency-Key"), "batch_inv_01:v1");
});

test("invoice statuses from the API map to UI actions", () => {
  assert.equal(invoiceStatus.parse("DRAFT"), "draft");
  assert.equal(invoiceStatus.parse("LUNAS"), "paid");
  assert.equal(invoiceStatus.safeParse("UNKNOWN").success, false);
});

test("deterministic 4xx business rejection does not lock subsequent writes", async () => {
  let calls = 0;
  const api = client(async () => {
    calls++;
    if (calls === 1) {
      return Response.json(
        {
          success: false,
          data: null,
          message: "Menu belum punya resep",
          errors: [{ code: "RECIPE_REQUIRED", field: "menu_id", detail: "internal" }],
          request_id: "req_recipe_1",
        },
        { status: 422 },
      );
    }
    return ok({ id: "p_new" });
  });
  await assert.rejects(api.write("invoices", { items: [] }), {
    code: "INVALID_INPUT",
    requestId: "req_recipe_1",
  });
  const saved = await api.write("partners", { name: "Bu Ani", role: "customer" });
  assert.deepEqual(saved, { id: "p_new" });
  assert.equal(calls, 2);
});

test("loadSnapshot accepts role both and deduplicates partners returned by customer and supplier queries", async () => {
  const api = client((url) => {
    const u = new URL(url);
    const key = u.pathname + u.search;
    const responses = {
      "/api/v1/session": { profile_id: "p1" },
      "/api/v1/profile": { id: "p1", name: "Mochi Hipud", owner_name: "Owner", currency: "IDR" },
      "/api/v1/notifications": { items: [] },
      "/api/v1/dashboard/summary": {
        total_cash_rp: 1000000,
        received_revenue_rp: 0,
        total_expenses_rp: 0,
      },
      "/api/v1/settings/tax": { tax_enabled: false, tax_pct: 11 },
      "/api/v1/partners?role=customer": [
        {
          id: "p_cust",
          name: "Bu Sari",
          role: "customer",
          phone: "081",
          active: true,
          used_in_transaction: false,
        },
        {
          id: "p_both",
          name: "Toko Serba",
          role: "both",
          phone: "082",
          active: true,
          used_in_transaction: false,
        },
        {
          id: "p_overlap",
          name: "Mitra Gabung",
          role: "customer",
          phone: "083",
          active: true,
          used_in_transaction: false,
        },
      ],
      "/api/v1/partners?role=supplier": [
        {
          id: "p_supp",
          name: "Toko Gula",
          role: "supplier",
          phone: "084",
          active: true,
          used_in_transaction: false,
        },
        {
          id: "p_both",
          name: "Toko Serba",
          role: "both",
          phone: "082",
          active: true,
          used_in_transaction: false,
        },
        {
          id: "p_overlap",
          name: "Mitra Gabung",
          role: "supplier",
          phone: "083",
          active: true,
          used_in_transaction: false,
        },
      ],
      "/api/v1/cash-accounts": [],
      "/api/v1/ingredients": [],
      "/api/v1/menus": [],
      "/api/v1/campaigns": [],
      "/api/v1/invoices": [],
      "/api/v1/expenses": [],
    };
    return ok(responses[key]);
  });

  const snap = await loadSnapshot(api, new AbortController().signal, false);
  assert.equal(snap.partners.length, 4);
  assert.deepEqual(Object.fromEntries(snap.partners.map((p) => [p.id, p.role])), {
    p_cust: "customer",
    p_both: "both",
    p_overlap: "both",
    p_supp: "supplier",
  });
});

test("OCR keeps the scoped receipt and base quantity for manual review without posting a purchase", async () => {
  const fixture = JSON.parse(
    await readFile("../modules/ocr-csv/contracts/ocr-csv-contract.json", "utf8"),
  ).ocr_purchase_preview_example;
  const file = new File(["fixture"], "bon.png", { type: "image/png" });
  const api = client((url) => {
    assert.ok(url.endsWith("/ocr/receipts"));
    return ok(fixture);
  });
  await assert.rejects(scan(api, file, "other"), /profil/);
  const draft = await scan(api, file, fixture.profile_id);
  assert.equal(draft.receipt_number, "TBJ-20261224-01");
  assert.equal(draft.ingredient_id, "ing_gula");
  assert.equal(draft.supplier_id, "partner_supp_jaya");
  assert.equal(draft.quantity_base_scaled, 10000000);
  assert.equal(draft.cash_account_id, "cash_kas_utama");
});

test("a lost purchase does not block invoice payment or lose its retry key", async () => {
  const calls = [];
  const api = client((url, init) => {
    calls.push([url, init.headers.get("Idempotency-Key"), init.body]);
    if (calls.length === 1) throw Error("lost");
    return ok({ id: "saved" });
  });
  const purchase = () => api.write("purchases", { amount_rp: 100000 });
  await assert.rejects(purchase(), { code: "NETWORK" });
  await api.pay("inv1", "cash", "TUNAI");
  await assert.rejects(api.write("purchases", { amount_rp: 200000 }), {
    code: "DUPLICATE_REQUEST",
  });
  await purchase();
  assert.deepEqual(calls[0], calls[2]);
  assert.equal(calls.length, 3);
});

test("insufficient cash shows the required amount and labels the last known balance", async () => {
  const api = client(() =>
    Response.json({ errors: [{ code: "INSUFFICIENT_CASH" }] }, { status: 422 }),
  );
  const { expenseError } = await import("./src/data/backend.ts");
  await assert.rejects(api.write("expenses", { amount_rp: 100000 }), (error) => {
    const message = expenseError(error, 100000, 20000);
    assert.match(message, /100.000/);
    assert.match(message, /20.000/);
    assert.match(message, /80.000/);
    return true;
  });
});

test("invoice filter can reach paid invoices beyond the first API page", async () => {
  const invoice = {
    number: "INV",
    customer_id: "c",
    customer_name: "Sari",
    date: "2026-12-01",
    due_date: "2026-12-10",
    lines: [],
    subtotal_rp: 100,
    discount_total_rp: 0,
    tax_pct: 0,
    tax_rp: 0,
    total_rp: 100,
    is_historical: false,
    created_at: "2026-12-01",
  };
  const api = client((url) => {
    const page = url.endsWith("?page=2") ? 2 : 1;
    return ok({
      items: [{ ...invoice, id: String(page), status: page === 2 ? "LUNAS" : "unpaid" }],
      page,
      total_pages: 2,
    });
  });
  const { readInvoiceSnapshot } = await import("./src/data/snapshot.ts");
  const { readInvoices } = await import("./src/data/snapshot.ts");
  const lastPage = await readInvoices(client(() => ok({
    items: [{ ...invoice, id: "101", status: "LUNAS" }],
    page: 101, limit: 1, total_items: 101, total_pages: 101,
  })), new AbortController().signal, { page: 101, limit: 1, status: "paid" });
  assert.equal(lastPage.items[0].status, "paid");
  const unstable = client(url => {
    const page = url.endsWith("?page=2") ? 2 : 1;
    return ok({
      page, limit: 2, total_items: page === 1 ? 3 : 4, total_pages: 2,
      items: [1, 2].map(n => ({ ...invoice, id: page + "-" + n, status: "unpaid" })),
    });
  });
  await assert.rejects(readInvoiceSnapshot(unstable, new AbortController().signal), {
    code: "INVALID_RESPONSE",
  });
  const rows = await readInvoiceSnapshot(api, new AbortController().signal);
  assert.deepEqual(
    rows.map((i) => i.status),
    ["unpaid", "paid"],
  );
  await assert.rejects(
    readInvoiceSnapshot(
      client(() => ok({ items: [], page: 1, total_pages: 2 })),
      new AbortController().signal,
    ),
  );
});

test("Vercel builds separate synthetic preview, API preview and production", async () => {
  const { checkDeployment } = await import("./deployment.mjs");
  const preview = { VERCEL_ENV: "preview", VITE_APP_ENV: "demo" };
  const live = { VERCEL_ENV: "production", VITE_APP_ENV: "production",
    VITE_API_BASE_URL: "https://api.example.test", VITE_CLERK_PUBLISHABLE_KEY: "pk_live_example" };
  assert.equal(checkDeployment(preview), "demo");
  assert.equal(checkDeployment(live), "production");
  assert.equal(checkDeployment({ ...live, VERCEL_ENV: "preview", VITE_APP_ENV: "preview",
    VITE_CLERK_PUBLISHABLE_KEY: "pk_test_example" }), "preview");
  for (const invalid of [
    {}, { VERCEL_ENV: "preview" }, { ...preview, VERCEL_ENV: "production" },
    { ...preview, VITE_API_BASE_URL: live.VITE_API_BASE_URL },
    { ...live, VITE_CLERK_PUBLISHABLE_KEY: "pk_test_example" },
    { ...live, VITE_DATABASE_URL: "secret" },
    { ...live, VITE_API_BASE_URL: "http://localhost:8080" },
    { ...live, VITE_API_BASE_URL: "https://example.test/api/v1" },
  ]) assert.throws(() => checkDeployment(invalid));
});

test("server invoice query requests one filtered page and accepts zero total pages", async () => {
  const { readInvoices } = await import("./src/data/snapshot.ts");
  const signal = new AbortController().signal;
  const urls = [];
  const api = client(url => {
    urls.push(url);
    return ok({items: [], page: 1, limit: 10, total_items: 0, total_pages: 0});
  });
  const result = await readInvoices(api, signal, { page: 1, limit: 10, status: "paid", q: "A & B" });
  assert.deepEqual(result, {items: [], page: 1, limit: 10, totalItems: 0, totalPages: 0});
  assert.deepEqual(urls, ["https://example.test/api/v1/invoices?page=1&limit=10&status=paid&q=A+%26+B"]);
  await assert.rejects(readInvoices(api, signal, { page: 1, limit: 101 }));
  assert.equal(urls.length, 1);
});

test("dashboard rejects truncated v1 invoice pages instead of showing incomplete totals", async () => {
  const { readInvoiceSnapshot } = await import("./src/data/snapshot.ts");
  const api = client(() => ok({ items: [], page: 1, limit: 10, total_items: 1, total_pages: 1 }));
  await assert.rejects(readInvoiceSnapshot(api, new AbortController().signal), {
    code: "INVALID_RESPONSE",
  });
});

test("a 503 from pending identity cannot discard a payment key after a lost response", async () => {
  const attempts = [];
  const api = client((_url, init) => {
    attempts.push([init.headers.get("Idempotency-Key"), init.body]);
    if (attempts.length === 1) throw Error("lost response");
    if (attempts.length === 2) {
      return Response.json({
        success: false,
        data: null,
        message: "Layanan profil belum tersedia.",
        errors: [{ code: "DATA_UNAVAILABLE" }],
        request_id: "req_identity",
      }, { status: 503 });
    }
    return ok({ id: "receipt" });
  });
  const pay = () => api.pay("inv1", "cash", "TUNAI");
  await assert.rejects(pay(), { code: "NETWORK" });
  await assert.rejects(pay(), { code: "SERVICE_UNAVAILABLE", requestId: "req_identity" });
  assert.equal(attempts.length, 2);
  await assert.rejects(api.pay("inv1", "other", "TUNAI"), { code: "DUPLICATE_REQUEST" });
  await pay();
  assert.deepEqual(attempts, [attempts[0], attempts[0], attempts[0]]);
});

test("loadSnapshot accepts ewallet cash accounts, partner address, and cash movements with source_type and normalized source", async () => {
  const api = client((url) => {
    const u = new URL(url);
    const key = u.pathname + u.search;
    const responses = {
      "/api/v1/session": { profile_id: "p1" },
      "/api/v1/profile": { id: "p1", name: "Mochi Hipud", owner_name: "Owner", currency: "IDR" },
      "/api/v1/notifications": { items: [] },
      "/api/v1/dashboard/summary": {
        total_cash_rp: 1050000,
        received_revenue_rp: 40000,
        total_expenses_rp: 10000,
      },
      "/api/v1/settings/tax": { tax_enabled: false, tax_pct: 11 },
      "/api/v1/partners?role=customer": [
        {
          id: "p_cust",
          name: "Bu Sari",
          role: "customer",
          phone: "0812",
          email: "sari@example.test",
          address: "Jl. Braga 10",
          active: true,
          used_in_transaction: false,
        },
      ],
      "/api/v1/partners?role=supplier": [],
      "/api/v1/cash-accounts": [
        { id: "c_cash", name: "Kas Utama", type: "cash", balance_rp: 500000, active: true },
        { id: "c_bank", name: "Bank Demo", type: "bank", balance_rp: 300000, active: true },
        { id: "c_ewallet", name: "QRIS Toko", type: "ewallet", balance_rp: 250000, active: true },
      ],
      "/api/v1/cash-accounts/c_cash/movements": [
        {
          id: "m1",
          account_id: "c_cash",
          direction: "in",
          amount_rp: 500000,
          label: "Saldo awal",
          source_type: "opening_balance",
          source: "seed",
          ref_id: "c_cash",
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
      "/api/v1/cash-accounts/c_bank/movements": [
        {
          id: "m2",
          account_id: "c_bank",
          direction: "in",
          amount_rp: 40000,
          label: "Bayar INV",
          source_type: "payment",
          source: "MANUAL",
          ref_id: "inv_1",
          created_at: "2026-12-02T00:00:00Z",
        },
      ],
      "/api/v1/cash-accounts/c_ewallet/movements": [
        {
          id: "m3",
          account_id: "c_ewallet",
          direction: "out",
          amount_rp: 10000,
          label: "Beli gula",
          source_type: "purchase",
          source: "ocr",
          ref_id: "pur_1",
          created_at: "2026-12-03T00:00:00Z",
        },
      ],
      "/api/v1/ingredients": [],
      "/api/v1/menus": [],
      "/api/v1/campaigns": [],
      "/api/v1/invoices": [],
      "/api/v1/expenses": [],
    };
    return ok(responses[key]);
  });

  const snap = await loadSnapshot(api, new AbortController().signal, false);
  assert.deepEqual(
    snap.cashAccounts.map((a) => a.type),
    ["cash", "bank", "ewallet"],
  );
  assert.equal(snap.partners[0].address, "Jl. Braga 10");
  assert.deepEqual(
    snap.cashMovements.map((m) => ({
      id: m.id,
      sourceType: m.sourceType,
      source: m.source,
    })),
    [
      { id: "m1", sourceType: "opening_balance", source: "MANUAL" },
      { id: "m2", sourceType: "payment", source: "MANUAL" },
      { id: "m3", sourceType: "purchase", source: "OCR" },
    ],
  );
});

test("partnerPayload strips unsupported UI fields for strict backend validation and paymentMethodForAccount maps ewallet", async () => {
  const { partnerPayload, paymentMethodForAccount } = await import("./src/data/snapshot.ts");
  assert.deepEqual(
    partnerPayload({
      code: "MTR-01",
      role: "customer",
      name: "Bu Sari",
      phone: "0812",
      email: "sari@example.test",
      city: "Bandung",
      address: "Jl. Braga 10",
      note: "Langganan",
      bankName: "BCA",
      bankAccountNo: "123",
      bankAccountHolder: "Sari",
      businessType: "UMKM",
      taxId: "01.234",
      billingAddress: "Jl. Asia Afrika",
      picName: "Rina",
      picRole: "Admin",
      picPhone: "0813",
      picEmail: "rina@example.test",
      paymentTerm: "Net 7",
      preferredMethod: "QRIS",
    }),
    {
      name: "Bu Sari",
      role: "customer",
      phone: "0812",
      email: "sari@example.test",
      address: "Jl. Braga 10",
      note: "Langganan",
    },
  );
  assert.deepEqual(
    partnerPayload({
      name: "Bu Dini",
      role: "supplier",
      phone: "0819",
      address: undefined,
      note: undefined,
    }),
    {
      name: "Bu Dini",
      role: "supplier",
      phone: "0819",
    },
  );
  assert.equal(paymentMethodForAccount("cash"), "TUNAI");
  assert.equal(paymentMethodForAccount("bank"), "TRANSFER");
  assert.equal(paymentMethodForAccount("ewallet"), "EWALLET");
  assert.equal(paymentMethodForAccount(undefined), "TUNAI");
});

test("invoice download keeps the server filename and uses authenticated PDF requests", async () => {
  const expected = "INV_SAL_INV_2026_0053_Sabtu 12 Des.pdf";
  const api = client((url, init) => {
    assert.equal(url,"https://example.test/api/v1/invoices/demo/pdf");
    assert.equal(init.headers.get("Authorization"),"Bearer test");
    return new Response("%PDF-1.7", {headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="'+expected+'"'}});
  });
  let name;
  const blob = await api.http.pdf("/api/v1/invoices/demo/pdf",undefined,n=>{name=n});
  assert.equal(name,expected);
  assert.equal(blob.type,"application/pdf");
});

test("cash reports normalize WIB dates and preserve account and period filters", async () => {
  const filter = "cash_account_id=kas&start_date=2030-05-01&end_date=2030-05-01";
  const api = client((url, init) => {
    assert.equal(init.headers.get("Authorization"), "Bearer test");
    assert.ok(url.endsWith("/reports/cash-flow?" + filter));
    return ok({ cash_in_rp: 500, cash_out_rp: 0, opening_balance_rp: 1000, closing_balance_rp: 1500,
      items: [{ id: "m", account_id: "kas", direction: "in", amount_rp: 500, label: "Bayar",
        source: "manual", source_type: "payment", ref_id: "p", created_at: "2030-04-30T17:01:00Z", date: "2030-05-01" }] });
  });
  const report = await readCashReport(api, filter, new AbortController().signal);
  assert.equal(report.items[0].date, "2030-05-01");
  assert.equal(report.closingBalanceRp, 1500);
});

test("CSV export uses a bearer token and rejects a JSON response", async () => {
  const path = "/api/v1/reports/cash-flow/export?format=csv";
  const api = client((url, init) => {
    assert.equal(init.headers.get("Authorization"), "Bearer test");
    return new Response("Tanggal,Akun", { headers: { "Content-Type": "text/csv; charset=utf-8" } });
  });
  assert.equal(await (await api.http.csv(path)).text(), "Tanggal,Akun");
  await assert.rejects(client(() => ok({})).http.csv(path), { code: "INVALID_RESPONSE" });
});

test("campaign dates use WIB, inclusive dates and no ambiguous discount", async () => {
  const { businessDate, campaignState, currentCampaign } = await import("./src/data/campaign.ts");
  assert.equal(businessDate(new Date("2027-01-31T17:00:00Z")), "2027-02-01");
  const c = { id: "c", menuId: "m", startDate: "2027-02-01", endDate: "2027-02-03", active: true };
  assert.equal(campaignState(c, "2027-01-31"), "Terjadwal");
  assert.equal(campaignState(c, "2027-02-04"), "Berakhir");
  assert.equal(currentCampaign([c], "m", c.startDate), c);
  assert.equal(currentCampaign([c], "m", c.endDate), c);
  assert.equal(currentCampaign([c,c], "m", c.endDate), undefined);
  assert.equal(currentCampaign([{...c,active:false}], "m", c.startDate), undefined);
});

test("audit uses server pages and keeps system events distinct", async () => {
  const { readAudit } = await import("./src/data/snapshot.ts");
  const api = client(url => {
    assert.ok(url.endsWith("/audit-logs?page=2"));
    return ok({items:[{id:"a",actor:"Sistem",source:"system",detail:"settings",action:"PATCH settings",created_at:"2027-02-01"}],page:2,total_pages:3});
  });
  const logs = await readAudit(api, new AbortController().signal, 2);
  assert.equal(logs.items[0].source,"SYSTEM");
  assert.equal(logs.totalPages,3);
});

test("campaign overlap is actionable and settings save in one request", async () => {
  const api=client((url,init)=>{
    assert.ok(init.headers.get("Idempotency-Key"));
    if (url.endsWith("/campaigns")) return Response.json({ errors:[{code:"CAMPAIGN_OVERLAP"}] },{status:409});
    assert.ok(url.endsWith("/settings"));
    assert.equal(init.method,"PATCH");
    assert.deepEqual(JSON.parse(init.body),{name:"Kedai",tax_pct:11.25,tax_enabled:true});
    return ok({tax_enabled:true});
  });
  await assert.rejects(api.write("campaigns",{name:"Promo"}),{code:"CAMPAIGN_OVERLAP"});
  await api.write("settings",{name:"Kedai",tax_pct:11.25,tax_enabled:true},"patch");
});

test("CSV corrections stay versioned and an expense preview defaults to history", async () => {
  const { reviseCsv, cancelCsv } = await import("./src/data/imports.ts");
  const p={ profile_id:"p",batch_id:"batch",dataset:"expense",version:1,status:"preview",is_duplicate_batch:false,
    headers:["Biaya"],mapping:{Biaya:0},mapping_source:"local_fallback",rows:[{row_index:1,values:{Biaya:"Gas"},status:"valid",issues:[]}],
    summary:{valid:1,error:0,duplicate:0}, impact:{notes:[]} };
  const api=client((url,init)=>{
    if(init.body instanceof FormData){ assert.equal(init.body.get("cash_account_id"),"cash"); return ok(p); }
    const input=JSON.parse(init.body);
    if(url.endsWith("/cancel")){assert.deepEqual(input,{batch_id:"batch",expected_version:2});return ok({status:"cancelled"});}
    assert.equal(init.method,"PATCH");
    assert.equal(input.expected_version,1);
    assert.equal(input.patch.expense_mode,"current_transaction");
    return ok({...p,version:2,expense_mode:"current_transaction"});
  });
  const batch=await previewCsv(api,new File(["data"],"test.csv"),"expense","p","cash");
  assert.equal(batch.expenseMode,"historical");
  const next=await reviseCsv(api,batch,"p",{expense_mode:"current_transaction"});
  assert.equal(next.expenseMode,"current_transaction");
  await cancelCsv(api,next);
});

test("receipt confirmation posts only the reviewed version and a stable key",async ()=>{
  const { finishReceipt, reviseReceipt } = await import("./src/data/imports.ts");
  const d=JSON.parse(await readFile("../modules/ocr-csv/contracts/ocr-csv-contract.json","utf8")).ocr_purchase_preview_example;
  const api=client((url,init)=>{
    const input=JSON.parse(init.body);
    if(init.method==="PATCH") {
      assert.equal(input.id,d.id);
      return ok({...d,version:d.version+1,needs_correction:false,impact:{cash_before_rp:200000,cash_after_rp:25000,stock_before_base_scaled:0,stock_after_base_scaled:10000000}});
    }
    assert.ok(url.endsWith("/"+d.id+"/confirm"));
    assert.deepEqual(input,{expected_version:d.version+1});
    assert.equal(init.headers.get("Idempotency-Key"),d.id+":confirm:"+(d.version+1));
    return ok({status:"approved"});
  });
  assert.throws(()=>finishReceipt(api,{...d,needs_correction:true},"confirm"));
  const next=await reviseReceipt(api,d,{total_price_rp:175000});
  await finishReceipt(api,next,"confirm");
});

test("Agent retries keep the original key, a fresh action gets a new key", async () => {
  for (const operation of ["create", "revise"]) {
    const keys = [];
    const api = agent(client((_url, init) => {
      keys.push(init.headers.get("Idempotency-Key"));
      if (keys.length === 1) throw Error("network");
      return ok(operation === "create" ? {kind:"clarify",question:"Kas mana?",candidates:[]} : {id:"d",version:2});
    }));
    const send = operation === "create" ? () => api.createDraft("beli gula") : () => api.reviseDraft("d",1,{quantity:2});
    await assert.rejects(send());
    await send();
    await send();
    assert.ok(keys[0]);
    assert.equal(keys[0], keys[1]);
    assert.notEqual(keys[1], keys[2]);
  }
});

test("duplicate supplier receipts retain their own API error", async () => {
  const api = client(() => Response.json({ success: false, errors: [{ code: "DUPLICATE_RECEIPT" }] }, { status: 409 }));
  await assert.rejects(api.write("purchases", { supplier_id: "s", receipt_number: "BON1" }), { code: "DUPLICATE_RECEIPT" });
});
