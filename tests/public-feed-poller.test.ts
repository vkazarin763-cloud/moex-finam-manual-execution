import assert from "node:assert/strict";
import { test } from "node:test";

import { pollPublicSignalFeed } from "../src/public-feed-poller.ts";

const signal = {
  signal_id: "0123456789abcdefabcd",
  instrument: "SBER@MISX",
  instrument_type: "stock",
  direction: "LONG",
  signal_created_at: new Date().toISOString(),
  horizon: "intraday",
  timeframe: "H1",
  entry_price: 278.5,
  stop_price: 270,
  target_prices: [290, 295]
};

function makeDb() {
  const rows = new Map<string, { status: string }>();
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              if (sql.startsWith("INSERT OR IGNORE")) {
                const id = String(args[0]);
                if (rows.has(id)) return { meta: { changes: 0 } };
                rows.set(id, { status: "pending" });
                return { meta: { changes: 1 } };
              }
              if (sql.startsWith("UPDATE")) {
                const id = String(args[args.length - 1]);
                const row = rows.get(id);
                if (row) row.status = sql.includes("status='sent'") ? "sent" : "failed";
                return { meta: { changes: row ? 1 : 0 } };
              }
              return { meta: { changes: 0 } };
            },
            async first<T>() {
              const row = rows.get(String(args[0]));
              return (row ?? null) as T | null;
            }
          };
        }
      };
    }
  };
  return { db: db as unknown as D1Database, rows };
}

test("polls a fresh public feed and sends each signal once", async () => {
  const originalFetch = globalThis.fetch;
  const { db, rows } = makeDb();
  let telegramCalls = 0;
  const feed = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    signal_count: 1,
    signals: [signal]
  };

  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("raw.githubusercontent.com")) {
      return new Response(JSON.stringify(feed), { status: 200 });
    }
    telegramCalls += 1;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 44 } }), { status: 200 });
  };

  try {
    const env = {
      DB: db,
      BOT_TOKEN: "test-token",
      ALLOWED_CHAT_IDS: "12345"
    };
    const first = await pollPublicSignalFeed(env);
    assert.equal(first.delivered, 1);
    assert.equal(telegramCalls, 1);
    assert.equal(rows.get(signal.signal_id)?.status, "sent");

    const second = await pollPublicSignalFeed(env);
    assert.equal(second.delivered, 0);
    assert.equal(second.skipped, 1);
    assert.equal(telegramCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects a stale feed snapshot without sending Telegram messages", async () => {
  const originalFetch = globalThis.fetch;
  const { db } = makeDb();
  globalThis.fetch = async () => new Response(JSON.stringify({
    schema_version: 1,
    generated_at: "2020-01-01T00:00:00Z",
    signal_count: 0,
    signals: []
  }), { status: 200 });

  try {
    const result = await pollPublicSignalFeed({
      DB: db,
      BOT_TOKEN: "test-token",
      ALLOWED_CHAT_IDS: "12345"
    });
    assert.equal(result.ok, false);
    assert.equal(result.error, "Public feed schema or freshness check failed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
