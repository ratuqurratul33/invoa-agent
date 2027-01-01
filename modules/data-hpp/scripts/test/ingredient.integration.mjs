import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";

test("one reviewed ingredient price serves two menus without rewriting past invoices", async (t) => {
  const admin = new URL(process.env.TEST_DB);
  assert.equal(admin.hostname, "127.0.0.1");
  assert.equal(admin.search, "");
  const name = "invoa_prices_" + randomUUID().replaceAll("-", "");
  const root = new pg.Client({ connectionString: admin.href });
  await root.connect();
  t.after(() => root.end());
  await root.query(`CREATE DATABASE ${name}`);
  const db = new pg.Client({ connectionString: new URL("/" + name, admin).href });
  try {
    await db.connect();
    const apply = async (file) =>
      db.query(await readFile(new URL("../../" + file, import.meta.url), "utf8"));
    await apply("migrations/0001_initial_schema.sql");
    await apply("seed/0001_mochi_hipud_seed.sql");
    await apply("migrations/0005_ingredient_version.sql");
    const profile = "profile_mochi_hipud_demo";
    await db.query(
      "INSERT INTO menu_items(id, profile_id, name, selling_price_rp) VALUES ('extra', $1, 'Extra', 22000)",
      [profile],
    );
    await db.query(
      `INSERT INTO menu_compositions(id, profile_id, menu_item_id, recipe_component_id)
      VALUES ('extra_component', $1, 'extra', 'rc_mochi_original')`,
      [profile],
    );

    const readPrices = async () =>
      (
        await db.query(
          `
      SELECT m.id, m.selling_price_rp::int, m.price_version AS menu_version,
             i.base_unit_price_rp::text, i.price_version, i.base_price_version
      FROM menu_items m JOIN menu_compositions c ON c.menu_item_id=m.id
      JOIN recipe_lines r ON r.recipe_component_id=c.recipe_component_id
      JOIN ingredients i ON i.id=r.ingredient_id
      WHERE i.profile_id=$1 AND i.id='ing_gula' ORDER BY m.id`,
          [profile],
        )
      ).rows;
    const initial = await readPrices();
    assert.equal(initial.length, 2);
    await db.query("UPDATE ingredients SET latest_purchase_price_rp=17.5001 WHERE id='ing_gula'");
    assert.deepEqual(
      await readPrices(),
      initial.map((row) => ({ ...row, price_version: 2 })),
    );
    const approve = (version) =>
      db.query(
        `
      UPDATE ingredients SET base_unit_price_rp=latest_purchase_price_rp,
        base_price_version=base_price_version+1
      WHERE profile_id=$1 AND id='ing_gula' AND price_version=$2`,
        [profile, version],
      );
    assert.equal((await approve(1)).rowCount, 0);
    assert.equal((await approve(2)).rowCount, 1);
    assert.equal((await approve(2)).rowCount, 0);
    const approved = initial.map((row) => ({
      ...row,
      base_unit_price_rp: "17.5001",
      price_version: 3,
      base_price_version: 2,
    }));
    assert.deepEqual(await readPrices(), approved);
    await db.query(
      "UPDATE menu_items SET selling_price_rp=21500 WHERE id='menu_mochi_original' AND price_version=1",
    );
    assert.deepEqual(await readPrices(), [
      approved[0],
      { ...approved[1], selling_price_rp: 21500, menu_version: 2 },
    ]);
    const past = await db.query(
      "SELECT unit_price_rp::int FROM invoice_lines WHERE id='il_demo_001_1'",
    );
    assert.equal(past.rows[0].unit_price_rp, 20000);
  } finally {
    await db.end();
    await root.query(`DROP DATABASE ${name}`);
  }
});
