import test from "node:test";
import assert from "node:assert/strict";
import { connect } from "./src/data/backend.ts";

import { readFile } from "node:fs/promises";
import { readHpp } from "./src/data/hpp.ts";
import { agent } from "./src/data/agent.ts";
import { loadSnapshot, invoiceStatus } from "./src/data/snapshot.ts";
import { previewCsv, confirmCsv } from "./src/data/imports.ts";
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
  const preview = await previewCsv(api, new File(["data"], "invoice.csv"), "invoice");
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
