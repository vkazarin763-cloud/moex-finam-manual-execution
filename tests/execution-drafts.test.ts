import test from "node:test";
import assert from "node:assert/strict";
import { createExecutionDraft } from "../src/execution-drafts.ts";

const payload = {
  telegramUserId: "7898623218",
  telegramChatId: "7898623218",
  signal: {
    sourceSignalId: "signal-20261206-002",
    instrument: "SBER@MISX",
    instrumentType: "stock",
    direction: "LONG",
    orderType: "limit",
    quantity: 1,
    signalPrice: "278.50",
    limitPrice: "278.40",
    stopLoss: "270.00",
    takeProfit: "295.00",
    timeInForce: "day",
    signalCreatedAt: new Date().toISOString()
  }
};

function makeEnv() {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const env = {
    SETUP_SECRET: "test-secret",
    ALLOWED_USER_IDS: "7898623218",
    ALLOWED_CHAT_IDS: "7898623218",
    REAL_TRADING_ENABLED: "false",
    DB: {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            calls.push({ sql, values });
            return {
              run: async () => ({ meta: { changes: sql.startsWith("INSERT OR IGNORE INTO execution_intents") ? 1 : 1 } }),
              first: async () => ({ id: "draft-1", status: "draft" })
            };
          }
        };
      }
    } as unknown as D1Database
  };
  return { env, calls };
}

test("rejects missing admin secret before touching the database", async () => {
  const { env, calls } = makeEnv();
  const response = await createExecutionDraft(new Request("https://worker.example/admin/order-draft", { method: "POST", body: "{}" }), env, null);
  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test("stores a validated draft and audit event without broker calls", async () => {
  const { env, calls } = makeEnv();
  const response = await createExecutionDraft(new Request("https://worker.example/admin/order-draft", { method: "POST", body: JSON.stringify(payload) }), env, "test-secret");
  const result = await response.json() as Record<string, unknown>;
  assert.equal(response.status, 200);
  assert.equal(result.status, "draft");
  assert.equal(result.brokerSubmissionImplemented, false);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((call) => !call.sql.toLowerCase().includes("finam")));
});

test("rejects non-allowlisted identity", async () => {
  const { env, calls } = makeEnv();
  const response = await createExecutionDraft(new Request("https://worker.example/admin/order-draft", { method: "POST", body: JSON.stringify({ ...payload, telegramUserId: "1" }) }), env, "test-secret");
  assert.equal(response.status, 403);
  assert.equal(calls.length, 0);
});
