import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

test("Clerk migration preserves legacy owners and binds each verified subject to one internal user", async () => {
  const url = new URL(process.env.TEST_DB);
  assert.equal(url.hostname, "127.0.0.1", "Use disposable loopback PostgreSQL");
  assert.equal(url.search, "");
  const name = "clerk_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: url.href });
  await admin.connect();
  const db = new pg.Client({ connectionString: new URL("/" + name, url).href });
  let created = false;
  try {
    await admin.query(`CREATE DATABASE ${name}`);
    created = true;
    await db.connect();
    await db.query("BEGIN");
    const dir = new URL("../../migrations/", import.meta.url);
    const apply = async (file) => db.query(await readFile(new URL(file, dir), "utf8"));
    await apply("0001_initial_schema.sql");
    await apply("0002_confirmation_replay.sql");
    await db.query(`
      INSERT INTO users (id,email,password_hash,display_name) VALUES
        ('legacy','legacy@example.test','existing','Legacy'),
        ('second','second@example.test','existing','Second');
      INSERT INTO business_profiles (id,owner_user_id,name) VALUES ('shop','legacy','Shop');
    `);
    await apply("0003_clerk_identity.sql");
    const legacy = await db.query(
      "SELECT id, password_hash, clerk_user_id FROM users WHERE id='legacy'",
    );
    assert.deepEqual(legacy.rows, [
      { id: "legacy", password_hash: "existing", clerk_user_id: null },
    ]);

    await db.query(`INSERT INTO users (id,email,clerk_user_id,display_name)
      VALUES ('new','new@example.test','user_New','New')`);
    await db.query(
      "UPDATE users SET clerk_user_id='user_Owner', password_hash=NULL WHERE id='legacy'",
    );
    await db.query("UPDATE users SET email='changed@example.test' WHERE id='legacy'");
    const lookup = (sub) =>
      db.query(
        `SELECT p.id FROM users u JOIN business_profiles p ON p.owner_user_id=u.id
       WHERE u.clerk_user_id=$1`,
        [sub],
      );
    assert.deepEqual((await lookup("user_Owner")).rows, [{ id: "shop" }]);
    assert.equal((await lookup("user_New")).rowCount, 0);
    assert.equal((await lookup("user_owner")).rowCount, 0);
    for (const [sub, code] of [
      ["user_Owner", "23505"],
      [null, "23514"],
      ["", "23514"],
      ["user_", "23514"],
      ["user_a b", "23514"],
      ["user_" + "a".repeat(124), "23514"],
    ]) {
      await db.query("SAVEPOINT rejected_binding");
      await assert.rejects(db.query("UPDATE users SET clerk_user_id=$1 WHERE id='new'", [sub]), {
        code,
      });
      await db.query("ROLLBACK TO rejected_binding");
    }
  } finally {
    try {
      await db.end();
      if (created) await admin.query(`DROP DATABASE ${name}`);
    } finally {
      await admin.end();
    }
  }
});
