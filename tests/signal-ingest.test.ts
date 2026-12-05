import { test } from "node:test";
import assert from "node:assert/strict";
import { ingestExternalSignal } from "../src/signal-ingest.ts";

const env = {
  DB: {
    prepare() { throw new Error("database must not be touched for rejected requests"); }
  } as unknown as D1Database,
  BOT_TOKEN: "test-token",
  ALLOWED_CHAT_IDS: "7898623218",
  SIGNAL_INGEST_SECRET: "test-secret"
};

test("rejects missing ingest secret", async () => {
  const request = new Request("https://worker.example/ingest/external-signal", {
    method: "POST",
    body: "{}"
  });
  const response = await ingestExternalSignal(request, env, null);
  assert.equal(response.status, 401);
});

test("rejects malformed or unsupported signal payloads", async () => {
  const request = new Request("https://worker.example/ingest/external-signal", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      signal_id: "abcdef1234567890",
      source: "telegram-signals-moex",
      source_url: "https://t.me/s/example",
      published_at: new Date().toISOString(),
      instrument: "SBER@MISX",
      direction: "BUY"
    })
  });
  const response = await ingestExternalSignal(request, env, "test-secret");
  assert.equal(response.status, 400);
});
