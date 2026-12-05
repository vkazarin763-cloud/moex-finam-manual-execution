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
    data?: string;
    from?: { id?: number };
    message?: { chat?: { id?: number }; message_id?: number; text?: string };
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

const SAFE_REPLY =
  "Сервис ручного исполнения запущен в безопасном режиме. Реальные заявки пока отключены.\n\n" +
  "Торговля: выключена. Автоматическая отправка заявок не выполняется.";

async function sendDemoSignal(chatId: number, env: Env): Promise<void> {
  const text = [
    "🧪 ТЕСТОВЫЙ СИГНАЛ — НЕ РЫНОЧНАЯ РЕКОМЕНДАЦИЯ",
    "",
    "SBER@MISX · LONG",
    "Тип инструмента: акция",
    "Источник: демонстрационный пример",
    "Цена входа: нет данных",
    "Stop Loss: нет данных",
    "Take Profit: нет данных",
    "",
    "Это тест интерфейса. Котировки не запрашивались."
  ].join("\n");

  await telegramApi(env, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: {
      inline_keyboard: [[
        { text: "📋 Открыть карточку (тест)", callback_data: "demo:preview" }
      ]]
    }
  });
}

function demoKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "Рыночная заявка (тест)", callback_data: "demo:type:market" }],
      [{ text: "Лимитная заявка (тест)", callback_data: "demo:type:limit" }],
      [
        { text: "Количество: 1", callback_data: "demo:qty:1" },
        { text: "10", callback_data: "demo:qty:10" },
        { text: "100", callback_data: "demo:qty:100" }
      ],
      [{ text: "Подтвердить просмотр (тест)", callback_data: "demo:confirm" }],
      [{ text: "Отменить тест", callback_data: "demo:cancel" }]
    ]
  };
}

function demoCardText(orderType: string, quantity: string, status = "только просмотр параметров.") {
  return [
    "📋 КАРТОЧКА СДЕЛКИ · ТЕСТ",
    "",
    "Инструмент: SBER@MISX",
    "Тип: акция",
    "Направление: LONG",
    `Тип заявки: ${orderType}`,
    "Цена входа: нет данных",
    "Текущая котировка: не запрашивалась",
    "Stop Loss: нет данных",
    "Take Profit: нет данных",
    `Количество: ${quantity}`,
    "",
    `Статус: ${status}`,
    "Реальные заявки отключены. Никакая заявка не будет отправлена."
  ].join("\n");
}

async function sendDemoPreview(chatId: number, env: Env): Promise<void> {
  await telegramApi(env, "sendMessage", {
    chat_id: chatId,
    text: demoCardText("не выбран", "не задано"),
    reply_markup: demoKeyboard()
  });
}

function readDemoCardState(text: string | undefined): { orderType: string; quantity: string } | null {
  if (!text?.includes("КАРТОЧКА СДЕЛКИ · ТЕСТ")) return null;
  const orderType = text.match(/^Тип заявки: (не выбран|Рыночная|Лимитная)$/m)?.[1];
  const quantity = text.match(/^Количество: (не задано|1|10|100)$/m)?.[1];
  if (!orderType || !quantity) return null;
  return { orderType, quantity };
}

async function editDemoCard(
  chatId: number,
  messageId: number,
  env: Env,
  orderType: string,
  quantity: string,
  status = "только просмотр параметров."
): Promise<void> {
  await telegramApi(env, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: demoCardText(orderType, quantity, status),
    reply_markup: status === "только просмотр параметров." ? demoKeyboard() : { inline_keyboard: [] }
  });
}

async function handleUpdate(update: TelegramUpdate, env: Env): Promise<void> {
  const message = update.message;
  if (message) {
    const userId = message.from?.id;
    const chatId = message.chat?.id;
    if (!allowed(userId, env.ALLOWED_USER_IDS) || !allowed(chatId, env.ALLOWED_CHAT_IDS)) {
      return;
    }

    const text = (message.text ?? "").trim().split("@")[0].split(" ")[0].toLowerCase();
    if (text === "/demo") {
      await sendDemoSignal(chatId!, env);
      return;
    }
    if (text === "/start" || text === "/status" || text === "/help") {
      await telegramApi(env, "sendMessage", { chat_id: chatId, text: SAFE_REPLY });
      return;
    }
    await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text: SAFE_REPLY + "\n\nДля проверки карточки отправь команду /demo."
    });
    return;
  }

  const callback = update.callback_query;
  if (callback) {
    const userId = callback.from?.id;
    const chatId = callback.message?.chat?.id;
    if (!allowed(userId, env.ALLOWED_USER_IDS) || !allowed(chatId, env.ALLOWED_CHAT_IDS)) {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "Доступ запрещён.",
        show_alert: true
      });
      return;
    }

    if (callback.data === "demo:preview") {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "Открываю тестовую карточку."
      });
      await sendDemoPreview(chatId!, env);
      return;
    }

    const messageId = callback.message?.message_id;
    const cardState = readDemoCardState(callback.message?.text);
    if (
      callback.data === "demo:type:market" ||
      callback.data === "demo:type:limit" ||
      callback.data === "demo:qty:1" ||
      callback.data === "demo:qty:10" ||
      callback.data === "demo:qty:100" ||
      callback.data === "demo:confirm" ||
      callback.data === "demo:cancel"
    ) {
      if (!messageId || !cardState) {
        await telegramApi(env, "answerCallbackQuery", {
          callback_query_id: callback.id,
          text: "Карточка устарела. Отправь /demo для новой карточки.",
          show_alert: true
        });
        return;
      }

      if (callback.data === "demo:type:market" || callback.data === "demo:type:limit") {
        const selectedType = callback.data.endsWith(":market") ? "Рыночная" : "Лимитная";
        await editDemoCard(chatId!, messageId, env, selectedType, cardState.quantity);
        await telegramApi(env, "answerCallbackQuery", {
          callback_query_id: callback.id,
          text: `В карточке выбран тип: ${selectedType}.`
        });
        return;
      }

      if (callback.data === "demo:qty:1" || callback.data === "demo:qty:10" || callback.data === "demo:qty:100") {
        const quantity = callback.data.split(":")[2];
        await editDemoCard(chatId!, messageId, env, cardState.orderType, quantity);
        await telegramApi(env, "answerCallbackQuery", {
          callback_query_id: callback.id,
          text: `В карточке выбрано количество: ${quantity}.`
        });
        return;
      }

      if (callback.data === "demo:confirm") {
        await editDemoCard(chatId!, messageId, env, cardState.orderType, cardState.quantity,
          "тестовый просмотр подтверждён — сделка не открыта.");
        await telegramApi(env, "answerCallbackQuery", {
          callback_query_id: callback.id,
          text: "Тест подтверждён. Заявка не отправлялась.",
          show_alert: true
        });
        return;
      }

      if (callback.data === "demo:cancel") {
        await editDemoCard(chatId!, messageId, env, cardState.orderType, cardState.quantity, "тест отменён.");
        await telegramApi(env, "answerCallbackQuery", {
          callback_query_id: callback.id,
          text: "Тест отменён. Реальные заявки отключены."
        });
        return;
      }
    }

    await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: `Выбран тестовый тип: ${selectedType}.`
      });
      await telegramApi(env, "sendMessage", {
        chat_id: chatId,
        text: `Тип заявки выбран: ${selectedType} (тест). Это не отправка заявки в Finam.`
      });
      return;
    }

    if (callback.data === "demo:qty:1" || callback.data === "demo:qty:10" || callback.data === "demo:qty:100") {
      const quantity = callback.data.split(":")[2];
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: `Тестовое количество: ${quantity}.`
      });
      await telegramApi(env, "sendMessage", {
        chat_id: chatId,
        text: `Количество выбрано: ${quantity} (тест). Это значение не передаётся брокеру.`
      });
      return;
    }

    if (callback.data === "demo:confirm") {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "Тестовый просмотр подтверждён. Заявка не отправлялась.",
        show_alert: true
      });
      await telegramApi(env, "sendMessage", {
        chat_id: chatId,
        text: "✅ Тест карточки подтверждён.\nРеальная сделка не открыта. В Финам ничего не отправлялось."
      });
      return;
    }

    if (callback.data === "demo:cancel") {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: callback.id,
        text: "Тестовая карточка закрыта."
      });
      await telegramApi(env, "sendMessage", {
        chat_id: chatId,
        text: "Тест отменён. Реальные заявки отключены."
      });
      return;
    }

    await telegramApi(env, "answerCallbackQuery", {
      callback_query_id: callback.id,
      text: "Неизвестное действие.",
      show_alert: true
    });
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

    if (request.method === "GET" && url.pathname === "/admin/setup-check") {
      return json({
        workerResponding: true,
        setupSecretConfigured: Boolean(env.SETUP_SECRET && env.SETUP_SECRET.length >= 32),
        botTokenConfigured: Boolean(env.BOT_TOKEN),
        webhookSecretConfigured: Boolean(env.WEBHOOK_SECRET),
        mode: env.APP_MODE || "safe-scaffold"
      });
    }

    if (request.method === "GET" && url.pathname === "/admin/setup") {
      return new Response(`<!doctype html>
<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Настройка Telegram</title>
<body style="font:16px system-ui;max-width:520px;margin:40px auto;padding:0 18px;background:#111;color:#eee">
<h2>Регистрация Telegram webhook</h2>
<p>Вставь SETUP_SECRET из Cloudflare. Он отправится защищённым запросом и не попадёт в адрес ссылки.</p>
<form id="f"><input id="s" type="password" autocomplete="off" required placeholder="SETUP_SECRET" style="box-sizing:border-box;width:100%;padding:14px;margin:8px 0;background:#222;color:white;border:1px solid #666;border-radius:8px">
<button style="padding:12px 18px">Зарегистрировать webhook</button></form><pre id="r" style="white-space:pre-wrap"></pre>
<script>
document.getElementById('f').addEventListener('submit',async e=>{e.preventDefault();const b=e.target.querySelector('button');const out=document.getElementById('r');b.disabled=true;out.textContent='Выполняется…';try{const res=await fetch('/admin/register-webhook',{method:'POST',headers:{'X-Setup-Secret':document.getElementById('s').value,'Content-Type':'application/json'},body:'{}'});const data=await res.json();out.textContent=res.ok?'Готово: Telegram webhook зарегистрирован.':'Ошибка: '+(data.error||res.status);if(res.ok){document.getElementById('s').value='';}}catch{out.textContent='Не удалось выполнить запрос. Попробуй ещё раз.'}finally{b.disabled=false;}});
</script></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    }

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
      return json({ error: "Webhook processing failed" }, 500);
    }
  }
};
