import test from "node:test";
import assert from "node:assert/strict";
import { inspectFinamConnection } from "../src/finam.ts";

const originalFetch = globalThis.fetch;

test("authenticates, reads session details and accounts without exposing the token", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/v1/sessions")) {
      return Response.json({ token: "private-session-token" });
    }
    if (url.endsWith("/v1/sessions/details")) {
      return Response.json({ account_ids: ["account-1"], readonly: true, expires_at: "2030-01-01T00:00:00Z" });
    }
    if (url.endsWith("/v1/accounts/account-1")) {
      return Response.json({ account_id: "account-1", type: "brokerage", status: "active", positions: [{}, {}] });
    }
    throw new Error("Unexpected API endpoint");
  }) as typeof fetch;

  try {
    const result = await inspectFinamConnection({ FINAM_API_SECRET: "private-api-secret" });
    assert.deepEqual(result, {
      authenticated: true,
      readonly: true,
      expiresAt: "2030-01-01T00:00:00Z",
      accounts: [{ accountId: "account-1", type: "brokerage", status: "active", positionsCount: 2 }]
    });
    assert.deepEqual(calls.map((call) => new URL(call.url).pathname), [
      "/v1/sessions",
      "/v1/sessions/details",
      "/v1/accounts/account-1"
    ]);
    assert.equal(calls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), { secret: "private-api-secret" });
    assert.deepEqual(JSON.parse(String(calls[1].init.body)), { token: "private-session-token" });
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
