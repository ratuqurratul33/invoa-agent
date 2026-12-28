import test from "node:test";
import assert from "node:assert/strict";
import { createPanel } from "../src/panel.ts";

const draft = {
  title: "Gula",
  summary: "10 kg",
  amount_rp: 175000,
  steps: [],
  impact: { cash_before_rp: 1000000, cash_after_rp: 825000 },
  id: "d1",
  version: 1,
  status: "awaiting_approval",
  action: "prepare_purchase_draft",
};
function client(overrides = {}) {
  return {
    createDraft: async () => draft,
    reviseDraft: async () => ({ ...draft, version: 2 }),
    cancelDraft: async () => ({ message: "Batal" }),
    approveDraft: async (d) => ({ message: "Tersimpan", draft: { ...d, status: "approved" } }),
    ...overrides,
  };
}

test("only the current draft can be approved, double-click submits once", async () => {
  const changes = [];
  let writes = 0;
  const panel = createPanel(
    client({
      approveDraft: async (d) => {
        writes++;
        return client().approveDraft(d);
      },
    }),
    async (change) => changes.push(change),
  );
  await panel.start("beli gula");
  await panel.onRevise(draft, { quantity: 8 });
  await panel.onApprove(draft);
  assert.equal(writes, 0);
  const latest = panel.read().draft;
  assert.equal(latest.version, 2);
  await Promise.all([panel.onApprove(latest), panel.onApprove(latest)]);
  assert.equal(writes, 1);
  assert.equal(panel.read().kind, "success");
  assert.deepEqual(changes, ["purchase"]);
});

test("cancel and stale versions do not trigger mutations on retry", async () => {
  let writes = 0;
  const panel = createPanel(
    client({
      approveDraft: async () => {
        writes++;
        throw { envelope: { code: "CONFLICT_VERSION" } };
      },
    }),
    async () => assert.fail(),
  );
  await panel.start("beli gula");
  await panel.onApprove(draft);
  assert.equal(panel.read().kind, "expired");
  await panel.onRetry();
  assert.equal(panel.read().kind, "awaiting_approval");
  assert.equal(writes, 1);
  await panel.onCancel(panel.read().draft);
  assert.equal(panel.read().kind, "cancelled");
  await panel.onApprove(draft);
  assert.equal(writes, 1);
});

test("an interrupted approval retries only on explicit action; logout clears the panel", async () => {
  let attempts = 0;
  const panel = createPanel(
    client({
      approveDraft: async (d) => {
        if (++attempts === 1) throw new Error("offline");
        return client().approveDraft(d);
      },
    }),
    async () => {},
  );
  await panel.start("beli gula");
  await panel.onApprove(draft);
  assert.equal(panel.read().kind, "error");
  assert.equal(attempts, 1);
  await panel.onRetry();
  assert.equal(panel.read().kind, "success");
  panel.dispose();
  await panel.onRetry();
  assert.equal(panel.read().kind, "idle");
  assert.equal(attempts, 2);
});

test("invalid approval versions never signal success or refresh the page", async () => {
  let refreshes = 0;
  const panel = createPanel(
    client({
      approveDraft: async (d) => ({
        message: "Tersimpan",
        draft: { ...d, status: "approved", version: 0 },
      }),
    }),
    async () => {
      refreshes++;
    },
  );
  await panel.start("beli gula");
  await panel.onApprove(draft);
  assert.equal(panel.read().kind, "error");
  assert.equal(refreshes, 0);
});

test("a denied session cannot be retried from the panel", async () => {
  let attempts = 0;
  const panel = createPanel(
    client({
      createDraft: async () => {
        attempts++;
        throw { envelope: { code: "UNAUTHENTICATED" } };
      },
    }),
    async () => {},
  );
  await panel.start("beli gula");
  await panel.onRetry();
  assert.equal(attempts, 1);
  assert.equal(panel.read().error.recoverable, false);
});

test("panel keeps actionable errors, never retries denied or rejected operations", async () => {
  for (const [code, recoverable] of [
    ["FORBIDDEN_PROFILE", false],
    ["INSUFFICIENT_BALANCE", false],
    ["RATE_LIMITED", true],
    ["MODEL_UNAVAILABLE", true],
  ]) {
    let tries = 0;
    const panel = createPanel(
      client({
        createDraft: async () => {
          tries++;
          throw {
            envelope: {
              code,
              hint: "internal details",
              recoverable: true,
              message: "internal details",
            },
          };
        },
      }),
      async () => assert.fail(),
    );
    await panel.start("stok");
    const { error } = panel.read();
    assert.equal(error.code, code);
    assert.equal(error.hint, undefined);
    assert.equal(error.recoverable, recoverable);
    assert.doesNotMatch(error.message, /internal details/);
    await panel.onRetry();
    assert.equal(tries, recoverable ? 2 : 1);
  }
});

test("an invalid response cannot enter approval or send another mutation", async () => {
  for (const bad of [
    { kind: "clarify", question: "?", candidates: [{}] },
    { kind: "clarify", question: "?", candidates: Array(9).fill({ id: "a", label: "A" }) },
    { kind: "answer", answer: 42 },
    { kind: "draft", draft: { ...draft, impact: null } },
    { kind: "draft", draft: { ...draft, impact: { ...draft.impact, stock_unit: {} } } },
    { kind: "draft", draft: { ...draft, steps: [{ label: "stok", source: {} }] } },
    { kind: "draft", draft: { ...draft, amount_rp: -1 } },
    { kind: "draft", draft: { ...draft, id: "unsafe key" } },
  ]) {
    const panel = createPanel(client({ createDraft: async () => bad }), async () => assert.fail());
    await panel.start("cek");
    assert.equal(panel.read().kind, "error");
  }
});
