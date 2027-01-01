import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { preview } from "vite";

test("built preview serves navigation and local assets without exposing API configuration files", async (t) => {
  const config = JSON.parse(await readFile("../vercel.json", "utf8"));
  const routes = config.rewrites.filter(rule => rule.destination === "/index.html");
  for (const path of ["/login", "/health", "/app/:path*"]) {
    assert.ok(routes.some(rule => rule.source === path), path);
  }
  const server = await preview({ preview: { host: "127.0.0.1", port: 0, open: false } });
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  const get = path => fetch(origin + path, { redirect: "error", signal: AbortSignal.timeout(5000) });
  const html = await readFile("dist/index.html", "utf8");
  for (const path of ["/", "/login", "/health", "/app/dashboard", "/app/invoices", "/app/expenses"]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.equal((await response.text()) === html, true, path);
  }
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(js|css))"/g)];
  assert.deepEqual(new Set(assets.map(match => match[2])), new Set(["js", "css"]));
  for (const [, path, type] of assets) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), type === "js" ? /javascript/ : /text\/css/);
    assert.ok((await response.arrayBuffer()).byteLength);
  }
  for (const path of ["/.env", "/.env.local", "/.vercel/project.json"]) {
    const response = await get(path);
    assert.ok([403, 404].includes(response.status) || (await response.text()) === html, path);
  }
});
