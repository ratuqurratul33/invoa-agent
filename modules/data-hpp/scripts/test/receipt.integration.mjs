import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";

const MIGRATIONS = [
  "migrations/0001_initial_schema.sql",
  "migrations/0002_confirmation_replay.sql",
  "migrations/0003_clerk_identity.sql",
  "migrations/0004_api_idempotency.sql",
  "migrations/0005_ingredient_version.sql",
  "migrations/0006_invoice_stock.sql",
  "migrations/0007_master_data_alignment.sql",
  "migrations/0008_purchase_receipt_number.sql",
];

const DB_SCRIPT = fileURLToPath(new URL("../db.mjs", import.meta.url));

function runPreflight(dbUrl) {
  const env = { ...process.env, DATABASE_URL_UNPOOLED: dbUrl };
  delete env.DATABASE_URL;
  delete env.DATABASE_URL_DIRECT;
  return execFileSync(process.execPath, [DB_SCRIPT, "preflight"], {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function withDisposableDb(t, prefix, run) {
  const admin = new URL(process.env.TEST_DB);
  assert.equal(admin.hostname, "127.0.0.1");
  assert.equal(admin.search, "");
  const name = `${prefix}_${randomUUID().replaceAll("-", "")}`;
  const dbUrl = new URL("/" + name, admin).href;
  const root = new pg.Client({ connectionString: admin.href });
  await root.connect();
  t.after(() => root.end());
  await root.query(`CREATE DATABASE ${name}`);
  const db = new pg.Client({ connectionString: dbUrl });
  try {
    await db.connect();
    const apply = async (file) =>
      db.query(await readFile(new URL("../../" + file, import.meta.url), "utf8"));
    await run(db, apply, dbUrl);
  } finally {
    await db.end();
    await root.query(`DROP DATABASE ${name}`);
  }
}

test("migration 0008 enforces purchase receipt_number checks and supplier-scoped uniqueness", async (t) => {
  await withDisposableDb(t, "invoa_receipt", async (db, apply, dbUrl) => {
    for (const file of MIGRATIONS) await apply(file);
    await apply("seed/0001_mochi_hipud_seed.sql");

    const profile = "profile_mochi_hipud_demo";
    await db.query(
      `INSERT INTO partners (id, profile_id, role, name)
       VALUES ('partner_supp_other', $1, 'supplier', 'Toko Baru')`,
      [profile],
    );

    await db.query(
      `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
       VALUES ('pur_r1', $1, 'partner_supp_jaya', 'cash_kas_utama', '2026-12-24', 175000, 'TBJ-20261224-01')`,
      [profile],
    );

    await assert.rejects(
      db.query(
        `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
         VALUES ('pur_r2', $1, 'partner_supp_jaya', 'cash_kas_utama', '2026-12-24', 175000, ' tbj-20261224-01 ')`,
        [profile],
      ),
      { code: "23505" },
    );

    await db.query(
      `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
       VALUES ('pur_r3', $1, 'partner_supp_other', 'cash_kas_utama', '2026-12-24', 100000, 'TBJ-20261224-01')`,
      [profile],
    );

    await db.query(
      `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
       VALUES
         ('pur_r4', $1, NULL, 'cash_kas_utama', '2026-12-24', 50000, 'BON-001'),
         ('pur_r5', $1, NULL, 'cash_kas_utama', '2026-12-24', 60000, 'BON-001'),
         ('pur_r6', $1, 'partner_supp_jaya', 'cash_kas_utama', '2026-12-24', 25000, NULL)`,
      [profile],
    );

    for (const [idx, badReceipt] of ["", "   ", "A".repeat(65), "BON\n1"].entries()) {
      await assert.rejects(
        db.query(
          `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
           VALUES ($2, $1, 'partner_supp_jaya', 'cash_kas_utama', '2026-12-24', 10000, $3)`,
          [profile, `pur_bad_${idx}`, badReceipt],
        ),
        { code: "23514" },
      );
    }

    assert.throws(
      () => runPreflight(dbUrl),
      (err) => {
        const stderr = err.stderr ?? "";
        return (
          err.status !== 0 &&
          /purchases_receipt_without_supplier=2/.test(stderr) &&
          !/BON-001|TBJ-20261224-01|profile_mochi_hipud_demo|partner_supp_jaya/.test(stderr)
        );
      },
    );
  });
});

test("db preflight detects pre-0007 catalog duplicates and clears before upgrading to 0008", async (t) => {
  await withDisposableDb(t, "invoa_preflight", async (db, apply, dbUrl) => {
    await apply(MIGRATIONS[0]);
    await apply("seed/0001_mochi_hipud_seed.sql");

    await db.query(
      `INSERT INTO ingredients (id, profile_id, name, category, base_unit, base_unit_price_rp, latest_purchase_price_rp)
       VALUES ('ing_dup_pre', 'profile_mochi_hipud_demo', ' gula pasir ', 'Bahan', 'g', 15.0000, 15.0000)`,
    );

    assert.throws(
      () => runPreflight(dbUrl),
      (err) => {
        const stderr = err.stderr ?? "";
        return (
          err.status !== 0 &&
          /ingredients=1/.test(stderr) &&
          !/profile_mochi_hipud_demo|gula pasir/i.test(stderr)
        );
      },
    );

    await db.query("DELETE FROM ingredients WHERE id = 'ing_dup_pre'");
    assert.match(runPreflight(dbUrl), /OK preflight clean/);

    for (const file of MIGRATIONS.slice(1)) await apply(file);
    const res = await db.query("SELECT receipt_number FROM purchases");
    assert.equal(res.rowCount, 0);
  });
});

test("migration 0009 enforces supplier_id for receipt_number and preflight detects offending rows without leaking business values", async (t) => {
  await withDisposableDb(t, "invoa_receipt_sup", async (db, apply, dbUrl) => {
    for (const file of MIGRATIONS) await apply(file);
    await apply("seed/0001_mochi_hipud_seed.sql");

    const profile = "profile_mochi_hipud_demo";
    await db.query(
      `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
       VALUES ('pur_missing_sup', $1, NULL, 'cash_kas_utama', '2026-12-24', 50000, 'BON-SECRET-99')`,
      [profile],
    );

    assert.throws(
      () => runPreflight(dbUrl),
      (err) => {
        const stderr = err.stderr ?? "";
        return (
          err.status !== 0 &&
          /purchases_receipt_without_supplier=1/.test(stderr) &&
          !/BON-SECRET-99|profile_mochi_hipud_demo|partner_supp_jaya/.test(stderr)
        );
      },
    );

    await db.query("DELETE FROM purchases WHERE id = 'pur_missing_sup'");
    assert.match(runPreflight(dbUrl), /OK preflight clean/);

    await apply("migrations/0009_purchase_receipt_requires_supplier.sql");

    await assert.rejects(
      db.query(
        `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
         VALUES ('pur_fail_0009', $1, NULL, 'cash_kas_utama', '2026-12-24', 50000, 'BON-FAIL-1')`,
        [profile],
      ),
      { code: "23514" },
    );

    await db.query(
      `INSERT INTO purchases (id, profile_id, supplier_id, cash_account_id, purchase_date, total_rp, receipt_number)
       VALUES
         ('pur_ok_null_both', $1, NULL, 'cash_kas_utama', '2026-12-24', 50000, NULL),
         ('pur_ok_with_sup', $1, 'partner_supp_jaya', 'cash_kas_utama', '2026-12-24', 175000, 'TBJ-20261224-01')`,
      [profile],
    );
  });
});
