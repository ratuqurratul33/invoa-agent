import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import pg from "pg";

const run = promisify(execFile);
const script = fileURLToPath(new URL("../db.mjs", import.meta.url));
const profile = "profile_mochi_hipud_demo";

test("invoice stock transitions in a disposable database", async (t) => {
  const admin = new URL(process.env.TEST_DB);
  assert.equal(admin.hostname, "127.0.0.1");
  assert.equal(admin.search, "");
  const name = "stock_" + randomUUID().replaceAll("-", "");
  const root = new pg.Client({ connectionString: admin.href });
  await root.connect();
  await root.query("CREATE DATABASE " + name);
  const url = new URL("/" + name, admin);
  const db = new pg.Client({ connectionString: url.href });
  t.after(async () => {
    await db.end();
    try {
      await root.query("DROP DATABASE " + name);
    } finally {
      await root.end();
    }
  });
  await db.connect();
  for (const cmd of ["migrate", "seed"]) {
    await run(process.execPath, [script, cmd], {
      env: { ...process.env, DATABASE_URL_UNPOOLED: url.href, DEMO_PROFILE_ID: profile },
    });
  }

  const draft = (id) =>
    db.query(
      `INSERT INTO invoices (id,profile_id,invoice_number,customer_id,status,issue_date,
      subtotal_rp,tax_base_rp,total_rp)
     VALUES ($1,$2,$1,'partner_cust_sari','draft',CURRENT_DATE,40000,40000,40000)`,
      [id, profile],
    );
  const apply = (id, action, amounts = null, owner = profile) =>
    db.query("SELECT apply_invoice_stock($1,$2,$3,$4)", [owner, id, action, amounts]);
  const stock = async () =>
    (
      await db.query(
        "SELECT stock_base::int AS qty FROM ingredients WHERE profile_id=$1 AND base_unit='g' ORDER BY id",
        [profile],
      )
    ).rows.map((row) => row.qty);
  const amounts = { ing_gula: 200, ing_tepung_ketan: 300 };

  await t.test("a lost issue response replays the committed result and rollback frees the key", async () => {
    await draft("lost");
    const key = randomUUID();
    const claim = () => db.query(
      "SELECT * FROM claim_api_request($1,'invoice.issue',$2,'lost',$3)", [profile, key, {}],
    );
    await db.query("BEGIN");
    assert.equal((await claim()).rowCount, 0);
    await apply("lost", "issue", amounts);
    await db.query("ROLLBACK");
    assert.deepEqual(await stock(), [5000, 3000]);

    await db.query("BEGIN");
    assert.equal((await claim()).rowCount, 0);
    await apply("lost", "issue", amounts);
    const body = { id: "lost", status: "unpaid" };
    await db.query("SELECT complete_api_request($1,'invoice.issue',$2,200,$3)", [profile, key, body]);
    await db.query("COMMIT");
    assert.deepEqual((await claim()).rows, [{ response_status: 200, response_body: body }]);
    assert.deepEqual(await stock(), [4800, 2700]);
    await apply("lost", "cancel");
    assert.deepEqual(await stock(), [5000, 3000]);
  });

  await t.test("issue once, reverse the recorded quantities once", async () => {
    await draft("a");
    await apply("a", "issue", amounts);
    await assert.rejects(apply("a", "issue", amounts), { code: "23514" });
    assert.deepEqual(await stock(), [4800, 2700]);
    await apply("a", "cancel");
    await assert.rejects(apply("a", "cancel"), { code: "23514" });
    assert.deepEqual(await stock(), [5000, 3000]);
    const result = await db.query(
      "SELECT count(*)::int AS n FROM stock_movements WHERE profile_id=$1 AND source_id='a'",
      [profile],
    );
    assert.equal(result.rows[0].n, 4);
  });

  await t.test("insufficient flour rolls back sugar, status and movements", async () => {
    await draft("b");
    await assert.rejects(apply("b", "issue", { ...amounts, ing_tepung_ketan: 3001 }), {
      code: "23514",
    });
    assert.deepEqual(await stock(), [5000, 3000]);
    await apply("b", "cancel");
    const result = await db.query("SELECT id FROM stock_movements WHERE source_id='b'");
    assert.equal(result.rowCount, 0);
  });

  await t.test("scope, import and quantity guards reject unsafe transitions", async () => {
    await draft("invalid");
    await assert.rejects(apply("invalid", "issue", amounts, "another"), { code: "23514" });
    await assert.rejects(apply("inv_demo_001", "cancel"), { code: "23514" });
    for (const input of [null, {}, { ing_gula: -1 }, { ing_gula: 1.0001 }, { missing: 1 }]) {
      await assert.rejects(apply("invalid", "issue", input), { code: "23514" });
    }
    assert.deepEqual(await stock(), [5000, 3000]);
  });

  await t.test("concurrent issues serialize on the invoice", async () => {
    await draft("race");
    const second = new pg.Client({ connectionString: url.href });
    await second.connect();
    try {
      const results = await Promise.allSettled([
        apply("race", "issue", amounts),
        second.query("SELECT apply_invoice_stock($1,'race','issue',$2)", [profile, amounts]),
      ]);
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(results.find((r) => r.status === "rejected").reason.code, "23514");
      assert.deepEqual(await stock(), [4800, 2700]);
      await apply("race", "cancel");
      assert.deepEqual(await stock(), [5000, 3000]);
    } finally {
      await second.end();
    }
  });

  await t.test("paid or delivered invoices cannot restore stock", async () => {
    await draft("c");
    await draft("d");
    for (const id of ["c", "d"]) await apply(id, "issue", amounts);
    await db.query("UPDATE invoices SET status='paid' WHERE id='c'");
    await db.query("UPDATE invoices SET delivered_at=now() WHERE id='d'");
    for (const id of ["c", "d"]) {
      await assert.rejects(apply(id, "cancel"), { code: "23514" });
      await assert.rejects(apply(id, "issue", amounts), { code: "23514" });
    }
    assert.deepEqual(await stock(), [4600, 2400]);
  });
});
