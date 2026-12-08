import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

const env = {
  DB: {} as D1Database,
  BOT_TOKEN: "test-token",
  ALLOWED_CHAT_IDS: "7898623218",
  SIGNAL_INGEST_SECRET: "test-secret"
} as Parameters<typeof worker.fetch>[1];

test("health identifies an informational agent signal gateway with trading disabled", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), env);
  const body = await response.json() as Record<string, unknown>;
  assert.equal(response.status, 200);
  assert.equal(body.service, "agent-signal-gateway");
  assert.equal(body.realTradingEnabled, false);
  assert.equal(body.orderSubmissionImplemented, false);
});

test("legacy manual-execution and Finam administration routes are unavailable", async () => {
  for (const path of ["/admin/finam-check", "/admin/setup", "/telegram/webhook", "/admin/register-webhook"]) {
    const response = await worker.fetch(new Request("https://worker.test" + path, { method: "POST" }), env);
    assert.equal(response.status, 404, path);
  }
});

test("legacy external-signal ingestion route is unavailable", async () => {
  const response = await worker.fetch(new Request("https://worker.test/ingest/external-signal", { method: "POST" }), env);
  assert.equal(response.status, 404);
});
