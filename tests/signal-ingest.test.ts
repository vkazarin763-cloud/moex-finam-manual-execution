import { test } from "node:test";
import assert from "node:assert/strict";
import { ingestExternalSignal } from "../src/signal-ingest.ts";

const env = {
  DB: {
    prepare() { throw new Error("database must not be touched for rejected requests"); }
  } as unknown as D1Database,
  BOT_TOKEN: "test-token",
  ALLOWED_CHAT_IDS: "123456789",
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


test("accepts MOEX FORTS futures and uses collection time when publication time is absent", async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const envWithDb = {
    ...env,
    DB: {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            calls.push({ sql, values });
            return {
              run: async () => ({ meta: { changes: 1 } }),
              first: async () => ({ status: "pending" })
            };
          }
        };
      }
    } as unknown as D1Database
  };
  const collectedAt = new Date().toISOString();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({ ok: true, result: { message_id: 123 } }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
  try {
    const request = new Request("https://worker.example/ingest/external-signal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        origin: "ai_agents",
        signal_id: "abcdef1234567890abcd",
        source: "telegram-futures",
        source_url: "https://t.me/s/demo",
        published_at: null,
        collected_at: collectedAt,
        instrument: "SI-6.26@FORTS",
        direction: "SHORT",
        entry_price: 95000
      })
    });
    const response = await ingestExternalSignal(request, envWithDb, "test-secret");
    assert.equal(response.status, 200);
    const insert = calls.find((call) => call.sql.includes("INSERT OR IGNORE"));
    assert.ok(insert);
    assert.equal(insert.values[0], "abcdef1234567890abcd");
    assert.equal(insert.values[1], "SI-6.26@FORTS");
    assert.equal(insert.values[3], collectedAt);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("formats approved Finam agent plans as system-calculated levels", async () => {
  let sentText = "";
  const envWithDb = {
    ...env,
    DB: {
      prepare() {
        return {
          bind() {
            return {
              run: async () => ({ meta: { changes: 1 } }),
              first: async () => ({ status: "pending" })
            };
          }
        };
      }
    } as unknown as D1Database
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { text: string };
    sentText = body.text;
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 456 } }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };
  try {
    const request = new Request("https://worker.example/ingest/agent-signal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        origin: "ai_agents",
        signal_id: "abcdef1234567890abcdef1234567890",
        source: "Finam independent AI scanner",
        source_url: "https://github.com/example/repo/actions/runs/123",
        published_at: new Date().toISOString(),
        instrument: "SBER@MISX",
        direction: "LONG",
        entry_price: 250.5,
        entry_text: "Finam: 250.5",
        stop_price: 245,
        target_prices: [261.5, 266, 272],
        completeness: "Finam quote + closed H1/D1 + agent review",
        decision: "approved"
      })
    });
    const response = await ingestExternalSignal(request, envWithDb, "test-secret");
    assert.equal(response.status, 200);
    assert.match(sentText, /Стоп \(Finam\): 245/);
    assert.match(sentText, /Цели \(Finam\): 261.5, 266, 272/);
    assert.match(sentText, /Котировка и уровни проверены по Finam/);
    assert.doesNotMatch(sentText, /Котировка не проверялась/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("does not resend an already pending signal", async () => {
  const envWithDb = {
    ...env,
    DB: {
      prepare(sql: string) {
        return {
          bind() {
            if (sql.includes("INSERT OR IGNORE")) {
              return { run: async () => ({ meta: { changes: 0 } }) };
            }
            if (sql.includes("SELECT status")) {
              return { first: async () => ({ status: "pending" }) };
            }
            throw new Error("unexpected database query");
          }
        };
      }
    } as unknown as D1Database
  };
  const request = new Request("https://worker.example/ingest/agent-signal", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      origin: "ai_agents",
      signal_id: "abcdef1234567890abcd",
      source: "telegram-futures",
      source_url: "https://t.me/s/demo",
      published_at: new Date().toISOString(),
      instrument: "SI-6.26@FORTS",
      direction: "SHORT"
    })
  });
  const response = await ingestExternalSignal(request, envWithDb, "test-secret");
  const body = await response.json() as { ok?: boolean; duplicate?: boolean };
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.duplicate, true);
});
