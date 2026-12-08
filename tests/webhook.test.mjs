import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

class FakeStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }
  bind(...values) {
    this.values = values;
    return this;
  }
  async run() {
    if (this.sql.includes("INSERT OR IGNORE INTO processed_telegram_updates")) {
      const id = this.values[0];
      const exists = this.db.processed.has(id);
      this.db.processed.add(id);
      return { meta: { changes: exists ? 0 : 1 } };
    }
    if (this.sql.includes("DELETE FROM processed_telegram_updates")) {
      this.db.processed.delete(this.values[0]);
      return { meta: { changes: 1 } };
    }
    throw new Error("Unexpected D1 run query: " + this.sql);
  }
  async first() {
    if (this.sql.includes("FROM demo_cards")) {
      const [chatId, messageId] = this.values;
      return this.db.cards.get(`${chatId}:${messageId}`) ?? null;
    }
    throw new Error("Unexpected D1 first query: " + this.sql);
  }
}

class FakeD1 {
  constructor() {
    this.processed = new Set();
    this.cards = new Map();
  }
  prepare(sql) {
    return new FakeStatement(this, sql);
  }
}

function makeEnv(DB) {
  return {
    DB,
    BOT_TOKEN: "test-token",
    WEBHOOK_SECRET: "test-webhook-secret",
    SETUP_SECRET: "test-setup-secret",
    ALLOWED_USER_IDS: "7898623218",
    ALLOWED_CHAT_IDS: "7898623218",
    REAL_TRADING_ENABLED: "false",
    APP_MODE: "safe-scaffold"
  };
}

async function postUpdate(update, env) {
  return worker.fetch(new Request("https://worker.test/telegram/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": env.WEBHOOK_SECRET
    },
    body: JSON.stringify(update)
  }), env);
}

test("the same Telegram update_id is processed only once", async () => {
  const DB = new FakeD1();
  const env = makeEnv(DB);
  const telegramCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    telegramCalls.push({
      method: String(url).split("/").pop(),
      payload: JSON.parse(init.body)
    });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 501 } }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    const update = {
      update_id: 900001,
      message: {
        from: { id: 7898623218 },
        chat: { id: 7898623218 },
        text: "/status"
      }
    };
    const first = await postUpdate(update, env);
    const second = await postUpdate(update, env);

    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { ok: true });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { ok: true, duplicate: true });
    assert.equal(telegramCalls.filter((call) => call.method === "sendMessage").length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a callback for a closed card cannot change its state", async () => {
  const DB = new FakeD1();
  DB.cards.set("7898623218:501", {
    owner_user_id: "7898623218",
    order_type: "Рыночная",
    quantity: "10",
    status: "confirmed"
  });
  const env = makeEnv(DB);
  const telegramCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    telegramCalls.push({
      method: String(url).split("/").pop(),
      payload: JSON.parse(init.body)
    });
    return new Response(JSON.stringify({ ok: true, result: true }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  try {
    const response = await postUpdate({
      update_id: 900002,
      callback_query: {
        id: "callback-old-card",
        data: "demo:confirm",
        from: { id: 7898623218 },
        message: { chat: { id: 7898623218 }, message_id: 501 }
      }
    }, env);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.deepEqual(telegramCalls.map((call) => call.method), ["answerCallbackQuery"]);
    assert.equal(DB.cards.get("7898623218:501").status, "confirmed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
