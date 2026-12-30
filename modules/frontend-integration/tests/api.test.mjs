import test from "node:test";
import assert from "node:assert/strict";
import { createApi } from "../src/api.ts";

function api(fetchImpl, getToken = async () => "test") {
  return createApi({ baseUrl: "https://example.test/", getToken, fetchImpl });
}
const number = (data) => {
  if (typeof data !== "number") throw new Error("unexpected payload");
  return data;
};

test("reads use the active session and validate the response", async () => {
  let token = null;
  let count = 0;
  const client = api(
    async (url, init) => {
      count++;
      assert.equal(url, "https://example.test/example");
      assert.equal(init.headers.get("Authorization"), "Bearer active");
      assert.equal(init.redirect, "error");
      return Response.json(125);
    },
    async () => token,
  );
  await assert.rejects(client.read("/example", number), { code: "UNAUTHENTICATED" });
  assert.equal(count, 0);
  token = "active";
  assert.equal(await client.read("/example", number), 125);
  await assert.rejects(client.read("//elsewhere.test/x", number), { code: "INVALID_INPUT" });
  assert.equal(count, 1);
  await assert.rejects(api(async () => Response.json("125")).read("/example", number), {
    code: "INVALID_RESPONSE",
  });
});

test("retrying a confirmation uses the same key, never the preview body", async () => {
  const calls = [];
  const client = api(async (_, init) => {
    calls.push([init.headers.get("Idempotency-Key"), JSON.parse(init.body)]);
    if (calls.length === 1) throw new Error("connection lost");
    return Response.json(2);
  });
  const confirm = () =>
    client.confirm("/confirm", { id: "batch1", version: 3, rows: ["private"] }, number);
  await assert.rejects(confirm(), { code: "NETWORK" });
  assert.equal(calls.length, 1);
  assert.equal(await confirm(), 2);
  assert.deepEqual(calls, Array(2).fill(["batch1:v3", { expected_version: 3 }]));
});

test("upload preserves browser multipart boundary, errors are safe, PDF must be a PDF", async () => {
  const form = new FormData();
  form.append("file", new Blob(["sample"]), "data.csv");
  const client = api(async (_, init) => {
    assert.equal(init.body, form);
    assert.equal(init.headers.has("Content-Type"), false);
    return Response.json({ code: "CONFLICT_VERSION", message: "private" }, { status: 409 });
  });
  await assert.rejects(
    client.post("/preview", form, number),
    (err) => err.code === "CONFLICT_VERSION" && !err.message.includes("private"),
  );
  await assert.rejects(api(async () => new Response("login")).pdf("/pdf"), {
    code: "INVALID_RESPONSE",
  });
  const pdf = await api(
    async () => new Response("%PDF-1.7", { headers: { "Content-Type": "application/pdf" } }),
  ).pdf("/pdf");
  assert.equal(pdf.type, "application/pdf");
});

test("business errors map documented codes and keep only a safe request id", async () => {
  for (const [raw, code] of [
    ["AUTH_INVALID", "UNAUTHENTICATED"],
    ["AUTH_EXPIRED", "UNAUTHENTICATED"],
    ["FORBIDDEN", "FORBIDDEN_PROFILE"],
    ["VALIDATION_ERROR", "INVALID_INPUT"],
    ["DATA_UNAVAILABLE", "NOT_FOUND"],
    ["AI_UNAVAILABLE", "MODEL_UNAVAILABLE"],
    ["AMBIGUOUS_DATA", "AMBIGUOUS_ENTITY"],
    ["RECIPE_REQUIRED", "INVALID_INPUT"],
    ["UNIT_MISMATCH", "INVALID_INPUT"],
    ["INSUFFICIENT_CASH", "INSUFFICIENT_BALANCE"],
    ["DUPLICATE_REQUEST", "DUPLICATE_REQUEST"],
    ["STALE_DATA", "CONFLICT_VERSION"],
    ["PLAN_EXPIRED", "CONFLICT_VERSION"],
    ["INVALID_PRICE", "INVALID_INPUT"],
    ["IN_USE", "INVALID_INPUT"],
    ["unknown", "INTERNAL_ERROR"],
  ]) {
    const client = api(async () =>
      Response.json(
        { errors: [{ code: raw, detail: "internal" }], request_id: "req_123" },
        { status: 409 },
      ),
    );
    await assert.rejects(
      client.read("/example", number),
      (e) => e.code === code && e.requestId === "req_123" && !e.message.includes("internal"),
    );
  }
  const denied = api(async () =>
    Response.json({ code: "STALE_DATA", request_id: "unsafe string" }, { status: 403 }),
  );
  await assert.rejects(denied.read("/example", number), {
    code: "FORBIDDEN_PROFILE",
    requestId: undefined,
  });
});

test("a timed-out write is not retried, and caller cancellation stays distinct", async () => {
  let calls = 0;
  const client = createApi({
    baseUrl: "https://example.test",
    getToken: async () => "test",
    timeoutMs: 25,
    fetchImpl: async (_, { signal }) => {
      calls++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(Response.json(1)), 200);
        signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(signal.reason);
          },
          { once: true },
        );
      });
    },
  });
  await assert.rejects(client.confirm("/confirm", { id: "a", version: 1 }, number), {
    code: "TIMEOUT",
  });
  assert.equal(calls, 1);
  const cancel = new AbortController();
  cancel.abort();
  await assert.rejects(client.read("/example", number, cancel.signal), { name: "AbortError" });
  assert.equal(calls, 1);
});
