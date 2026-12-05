import test from "node:test";
import assert from "node:assert/strict";
import { inspectFinamConnection } from "../src/finam.ts";

const originalFetch = globalThis.fetch;

test("authenticates and returns a sanitized Finam account snapshot without exposing the token", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/v1/sessions")) {
      return Response.json({ token: "private-session-token" });
    }
    if (url.endsWith("/v1/sessions/details")) {
      return Response.json({ account_ids: ["account-1"], readonly: false, expires_at: "2030-01-01T00:00:00Z" });
    }
    if (url.endsWith("/v1/accounts/account-1")) {
      return Response.json({
        account_id: "account-1",
        type: "brokerage",
        status: "active",
        equity: { value: "125000.50" },
        unrealized_profit: { value: "1500.25" },
        cash: [{ currency_code: "RUB", units: "100000", nanos: 500000000 }],
        positions: [{
          symbol: "SBER@MISX",
          quantity: { value: "10" },
          average_price: { value: "250.00" },
          current_price: { value: "275.00" },
          daily_pnl: { value: "100.00" },
          unrealized_pnl: { value: "250.00" }
        }]
      });
    }
    throw new Error("Unexpected API endpoint");
  }) as typeof fetch;

  try {
    const result = await inspectFinamConnection({ FINAM_API_SECRET: "private-api-secret" });
    assert.deepEqual(result, {
      authenticated: true,
      readonly: false,
      expiresAt: "2030-01-01T00:00:00Z",
      accounts: [{
        accountId: "account-1",
        type: "brokerage",
        status: "active",
        equity: "125000.50",
        unrealizedProfit: "1500.25",
        cash: [{ currencyCode: "RUB", units: "100000", nanos: 500000000 }],
        positionsCount: 1,
        positions: [{
          symbol: "SBER@MISX",
          quantity: "10",
          averagePrice: "250.00",
          currentPrice: "275.00",
          dailyPnl: "100.00",
          unrealizedPnl: "250.00"
        }]
      }]
    });
    assert.deepEqual(calls.map((call) => new URL(call.url).pathname), [
      "/v1/sessions",
      "/v1/sessions/details",
      "/v1/accounts/account-1"
    ]);
    assert.equal(calls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), { secret: "private-api-secret" });
    assert.deepEqual(JSON.parse(String(calls[1].init.body)), { token: "private-session-token" });
    assert.equal(calls[2].init.method, "GET");
    assert.equal((calls[2].init.headers as Record<string, string>).authorization, "Bearer private-session-token");
    assert.ok(!JSON.stringify(result).includes("private-session-token"));
    assert.ok(!JSON.stringify(result).includes("private-api-secret"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("does not call Finam when the API secret is missing", async () => {
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    return Response.json({});
  }) as typeof fetch;
  try {
    await assert.rejects(
      inspectFinamConnection({ FINAM_API_SECRET: "" }),
      /credentials are not configured/
    );
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("does not expose a broker error response body", async () => {
  globalThis.fetch = (async () => new Response("sensitive broker response", { status: 401 })) as typeof fetch;
  try {
    await assert.rejects(
      inspectFinamConnection({ FINAM_API_SECRET: "private-api-secret" }),
      (error: Error) => {
        assert.match(error.message, /HTTP 401/);
        assert.ok(!error.message.includes("sensitive broker response"));
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
