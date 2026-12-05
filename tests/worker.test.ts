import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

const originalFetch = globalThis.fetch;
const env = {
  FINAM_API_SECRET: "private-api-secret",
  SETUP_SECRET: "setup-secret-for-test",
  APP_MODE: "safe-scaffold",
  REAL_TRADING_ENABLED: "false"
} as Parameters<typeof worker.fetch>[1];

test("health endpoint explicitly reports that order submission is not implemented", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), env);
  const body = await response.json() as Record<string, unknown>;
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.realTradingEnabled, false);
  assert.equal(body.orderSubmissionImplemented, false);
});

test("Finam check rejects missing setup authorization before contacting Finam", async () => {
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    return Response.json({});
  }) as typeof fetch;
  try {
    const response = await worker.fetch(new Request("https://worker.test/admin/finam-check", { method: "POST" }), env);
    assert.equal(response.status, 401);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("authorized Finam check returns only a read-only summary and calls read endpoints only", async () => {
  const paths: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    paths.push(url.pathname);
    if (url.pathname === "/v1/sessions") return Response.json({ token: "private-session-token" });
    if (url.pathname === "/v1/sessions/details") return Response.json({ account_ids: [], readonly: true });
    throw new Error("Unexpected endpoint");
  }) as typeof fetch;

  try {
    const request = new Request("https://worker.test/admin/finam-check", {
      method: "POST",
      headers: { "X-Setup-Secret": "setup-secret-for-test" }
    });
    const response = await worker.fetch(request, env);
    const body = await response.json() as Record<string, unknown>;
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.mode, "read-only-check");
    assert.equal(body.orderSubmissionImplemented, false);
    assert.deepEqual(paths, ["/v1/sessions", "/v1/sessions/details"]);
    assert.ok(!JSON.stringify(body).includes("private-session-token"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
