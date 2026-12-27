import test from "node:test";
import assert from "node:assert/strict";
import { buildCsvPreview, parseRupiahCell } from "../web/src/lib/csvMapper.ts";

test("parseRupiahCell accepts valid Rupiah formats and rejects malformed values", () => {
  assert.equal(parseRupiahCell("Rp175.000"), 175000);
  assert.equal(parseRupiahCell("15000"), 15000);
  assert.equal(parseRupiahCell("Rp 20.000,00"), 20000);
  assert.ok(Number.isNaN(parseRupiahCell("-5000")));
  assert.ok(Number.isNaN(parseRupiahCell("abc")));
});

test("buildCsvPreview handles all 5 Kanban datasets with duplicate and error detection", async () => {
  const customer = await buildCsvPreview(
    "nama pelanggan;no hp\nBu Sari;081200000001\nBu Sari;081200000001\n;081200000002",
    "customer",
  );
  assert.equal(customer.mappingSource, "local_fallback");
  assert.deepEqual(customer.summary, { valid: 1, duplicate: 1, error: 1 });

  const material = await buildCsvPreview(
    "nama bahan;category;unit;stok awal;harga satuan;tgl\nGula Pasir;Bahan;g;5000;15;2026-12-25",
    "material",
  );
  assert.deepEqual(material.summary, { valid: 1, duplicate: 0, error: 0 });

  const recipe = await buildCsvPreview(
    "nama menu;hasil batch;selling price;nama bahan;qty;unit\nMochi Original;10;20000;Gula Pasir;1000;g",
    "recipe",
  );
  assert.deepEqual(recipe.summary, { valid: 1, duplicate: 0, error: 0 });

  const invoice = await buildCsvPreview(
    "no invoice;customer;tgl;produk;qty;price;nominal;status pembayaran\nINV-01;Bu Sari;2026-12-25;Mochi Original;2;20000;40000;Lunas\nINV-01;Bu Sari;2026-12-25;Mochi Original;2;20000;40000;Lunas",
    "invoice",
  );
  assert.deepEqual(invoice.summary, { valid: 1, duplicate: 1, error: 0 });

  const expense = await buildCsvPreview(
    "pengeluaran;tgl;nominal;sumber kas\nListrik;2026-12-25;50000;Kas utama\nGas;2026-12-25;salah;Kas utama",
    "expense",
  );
  assert.deepEqual(expense.summary, { valid: 1, duplicate: 0, error: 1 });
});

test("buildCsvPreview uses AI mapper when available and falls back safely on failure", async () => {
  const csv = "col_a;col_b\nKak Dini;081200000009";
  const withAi = await buildCsvPreview(csv, "customer", {
    aiSuggester: async () => ({ Pelanggan: 0, Telepon: 1 }),
  });
  assert.equal(withAi.mappingSource, "ai");
  assert.equal(withAi.summary.valid, 1);
  assert.equal(withAi.rows[0].values.Pelanggan, "Kak Dini");

  const withFallback = await buildCsvPreview(
    "Pelanggan;Telepon\nKak Dini;081200000009",
    "customer",
    {
      aiSuggester: async () => {
        throw new Error("AI timeout");
      },
    },
  );
  assert.equal(withFallback.mappingSource, "local_fallback");
  assert.equal(withFallback.summary.valid, 1);
});

test("buildCsvPreview enforces BR-02 bounds and supports multi-item invoices", async () => {
  const material = await buildCsvPreview(
    "Bahan;Satuan;Stok;Harga dasar\nGula;g;0;15\nGaram;g;-5;10",
    "material",
  );
  assert.deepEqual(material.summary, { valid: 1, duplicate: 0, error: 1 });

  const recipe = await buildCsvPreview(
    "Menu;Porsi;Bahan;Jumlah;Satuan\nMochi;0;Gula;100;g\nMochi;10;Gula;0;g\nMochi;1,5;Gula;100;g\nMochi;10;Gula;100,5;g",
    "recipe",
  );
  assert.deepEqual(recipe.summary, { valid: 1, duplicate: 0, error: 3 });

  const multiItemInvoice = await buildCsvPreview(
    "Nomor;Pelanggan;Item;Jumlah;Total;Status\nINV-09;Bu Sari;Mochi Original;2;40000;Lunas\nINV-09;Bu Sari;Mochi Coklat;1;22000;Lunas\nINV-09;Bu Sari;Mochi Original;2;40000;Lunas",
    "invoice",
  );
  assert.deepEqual(multiItemInvoice.summary, { valid: 2, duplicate: 1, error: 0 });
});
