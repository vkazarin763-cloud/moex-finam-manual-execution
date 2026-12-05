export interface Env {
  DB: D1Database;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  SETUP_SECRET: string;
  ALLOWED_USER_IDS: string;
  ALLOWED_CHAT_IDS: string;
  REAL_TRADING_ENABLED: string;
  APP_MODE: string;
}

type TelegramUpdate = {
  update_id?: number;
  message?: {
    from?: { id?: number };
    chat?: { id?: number };
    text?: string;
  };
  callback_query?: {
    id: string;
    from?: { id?: number };
    message?: { chat?: { id?: number } };
  };
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });

function allowed(value: number | undefined, list: string): boolean {
  if (value === undefined || !list.trim()) return false;
  return list.split(",").map((item) => item.trim()).includes(String(value));
}

async function telegramApi(env: Env, method: string, payload: Record<string, unknown>) {
  if (!env.BOT_TOKEN) throw new Error("BOT_TOKEN is not configured");
  const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`Telegram API returned HTTP ${response.status}`);
  const result = await response.json() as { ok?: boolean; description?: string };
  if (!result.ok) throw new Error("Telegram API rejected the request");
  return result;
}

async function handleUpdate(update: TelegramUpdate, env: Env): Promise<void> {
  const message = update.message;
  if (message) {
    const userId = message.from?.id;
    const chatId = message.chat?.id;
    if (!allowed(userId, env.ALLOWED_USER_IDS) || !allowed(chatId, env.ALLOWED_CHAT_IDS)) {
      return;
    }

    const text = (message.text ?? "").trim();
    let reply = "Сервис ручного исполнения запущен в безопасном режиме. Реальные заявки пока отключены.";
    if (text === "/start" || text === "/status") {
      reply += "\n\nТорговля: выключена. Автоматическая отправка заявок не выполняется.";
    }
    await telegramApi(env, "sendMessage", { chat_id: chatId, text: reply });
    return;
  }

  const callback = update.callback_query;
  if (callback) {
    const userId = callback.from?.id;
    const chatId = callback.message?.chat?.id;
    if (allowed(userId, env.ALLOWED_USER_IDS) && allowed(chatId, env.ALLOWED_CHAT_IDS)) {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "Реальные заявки пока отключены. Это безопасная тестовая версия.",
        show_alert: true
      });
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        ok: true,
        mode: env.APP_MODE || "safe-scaffold",
        realTradingEnabled: env.REAL_TRADING_ENABLED === "true",
        orderSubmissionImplemented: false
      });
    }

    // One-time setup helper: register this Worker as the Telegram webhook.
    // It is protected by a separate secret sent only in a request header.
    if (request.method === "POST" && url.pathname === "/admin/register-webhook") {
      const setupSecret = request.headers.get("X-Setup-Secret");
      if (!env.SETUP_SECRET || setupSecret !== env.SETUP_SECRET) {
        return json({ error: "Unauthorized" }, 401);
      }
      try {
        await telegramApi(env, "setWebhook", {
          url: `${url.origin}/telegram/webhook`,
          secret_token: env.WEBHOOK_SECRET,
          allowed_updates: ["message", "callback_query"],
          drop_pending_updates: false
        });
        return json({ ok: true, webhookRegistered: true });
      } catch {
        return json({ error: "Webhook registration failed" }, 502);
      }
    }

    if (request.method !== "POST" || url.pathname !== "/telegram/webhook") {
      return json({ error: "Not found" }, 404);
    }

    const suppliedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!env.WEBHOOK_SECRET || suppliedSecret !== env.WEBHOOK_SECRET) {
      return json({ error: "Unauthorized" }, 401);
    }

    let update: TelegramUpdate;
    try {
      update = await request.json() as TelegramUpdate;
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }

    try {
      await handleUpdate(update, env);
      return json({ ok: true });
    } catch {
      // Do not leak credentials, provider responses, or internal exception details.
      return json({ error: "Webhook processing failed" }, 500);
    }
  }
};
