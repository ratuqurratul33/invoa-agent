import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import pg from "pg";

const run = promisify(execFile);
const script = fileURLToPath(new URL("../db.mjs", import.meta.url));
const admin = new URL(process.env.TEST_DB);
assert.equal(admin.hostname, "127.0.0.1", "Use a disposable loopback PostgreSQL server");
assert.equal(admin.search, "");

test("migrations, read-only verification, demo reset and replay index", async (t) => {
  const name = "invoa_test_" + randomUUID().replaceAll("-", "");
  const root = new pg.Client({ connectionString: admin.href });
  await root.connect();

  await root.query(`CREATE DATABASE ${name}`);
  const url = new URL("/" + name, admin);
  const target = url.hostname + ":" + (url.port || "5432") + url.pathname;
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  t.after(async () => {
    await db.end();
    try {
      await root.query(`DROP DATABASE ${name}`);
    } finally {
      await root.end();
    }
  });
  const cli = (command, args = [], env = {}) =>
    run(process.execPath, [script, command, ...args], {
      env: {
        ...process.env,
        DATABASE_URL_UNPOOLED: url.href,
        DEMO_PROFILE_ID: "profile_mochi_hipud_demo",
        ...env,
      },
    });
  const count = async () =>
    Number((await db.query("SELECT count(*) FROM business_profiles")).rows[0].count);
  await Promise.all([cli("migrate"), cli("migrate")]);
  await t.test("schema readiness does not require a seed and detects a missing migration", async () => {
    await cli("schema");
    await db.query("UPDATE schema_migrations SET version='hidden' WHERE version='0002_confirmation_replay.sql'");
    try {
      await assert.rejects(cli("schema"), /0002_confirmation_replay/);
    } finally {
      await db.query("UPDATE schema_migrations SET version='0002_confirmation_replay.sql' WHERE version='hidden'");
    }
    assert.equal(await count(), 0);
  });
  await t.test("verification on an empty database cannot populate it", async () => {
    await assert.rejects(cli("verify"));
    assert.equal(await count(), 0);
  });
  await t.test("db:check shows the actual port inherited from PGPORT", async () => {
    const indirect = new URL(url);
    indirect.port = "";
    const { stdout } = await cli("check", [], {
      DATABASE_URL_UNPOOLED: indirect.href,
      PGPORT: url.port || "5432",
    });
    assert.ok(stdout.includes(target));
  });
  await cli("seed");
  await cli("seed");
  await cli("verify");
  await t.test("refuse reset without exact target or for a different profile", async () => {
    await assert.rejects(cli("reset"));
    await assert.rejects(cli("reset", ["--confirm-reset", "wrong"]));
    await assert.rejects(cli("reset", ["--confirm-reset", target], { DEMO_PROFILE_ID: "another" }));
    assert.equal(await count(), 1);
  });
  await t.test("audit replay index applied exactly once", async () => {
    const result = await db.query(
      "SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname='idx_audit_confirmation_replay'",
    );
    assert.equal(result.rowCount, 1);
  });
  await t.test("verify detects a missing confirmation index without rebuilding it", async () => {
    await db.query("ALTER INDEX idx_audit_confirmation_replay RENAME TO hidden_replay");
    try {
      await assert.rejects(cli("verify"), /idx_audit_confirmation_replay/);
    } finally {
      await db.query("ALTER INDEX hidden_replay RENAME TO idx_audit_confirmation_replay");
    }
    await cli("verify");
  });
  await t.test("seed and reset both require the designated demo owner", async () => {
    await db.query("UPDATE users SET is_demo=false WHERE id='user_owner_mochi'");
    await assert.rejects(cli("seed"));
    await assert.rejects(cli("reset", ["--confirm-reset", target]));
    assert.equal(await count(), 1);
    await db.query("UPDATE users SET is_demo=true WHERE id='user_owner_mochi'");
  });
  await db.query(
    "INSERT INTO users(id,email,password_hash,display_name) VALUES ('other','other@example.test','test','Other')",
  );
  await db.query(
    "INSERT INTO business_profiles(id,owner_user_id,name) VALUES ('other_profile','other','Another profile')",
  );
  await t.test("concurrent writes replay only for identical profile, operation, target and payload", async () => {
    const second = new pg.Client({ connectionString: url.href });
    await second.connect();
    const profile = "profile_mochi_hipud_demo";
    const key = randomUUID();
    const begin = (client, target = "item", payload = { a: 1, b: 2 }, scope = profile, op = "edit") =>
      client.query("SELECT * FROM claim_api_request($1,$2,$3,$4,$5)", [scope, op, key, target, payload]);
    try {
      await db.query("BEGIN");
      assert.equal((await begin(db)).rowCount, 0);
      await second.query("BEGIN");
      const waiting = begin(second, "item", { b: 2, a: 1 });
      await db.query("SELECT complete_api_request($1,$2,$3,200,$4)", [profile, "edit", key, { id: "saved" }]);
      await db.query("COMMIT");
      assert.deepEqual((await waiting).rows, [{ response_status: 200, response_body: { id: "saved" } }]);
      await second.query("COMMIT");
      await assert.rejects(begin(db, "changed"), /DUPLICATE_REQUEST/);
      await assert.rejects(begin(db, "item", { a: 0 }), /DUPLICATE_REQUEST/);
      for (const [scope, op] of [["other_profile", "edit"], [profile, "create"]]) {
        await db.query("BEGIN");
        assert.equal((await begin(db, "item", {}, scope, op)).rowCount, 0);
        await db.query("ROLLBACK");
      }
      await assert.rejects(begin(db, "item", {}, profile, "orphan"), /INCOMPLETE_REQUEST/);
    } finally {
      await db.query("ROLLBACK");
      await second.end();
    }
  });
  await cli("reset", ["--confirm-reset", target]);
  assert.deepEqual((await db.query("SELECT id FROM business_profiles")).rows, [
    { id: "other_profile" },
  ]);
});
