import { prepareExecutionIntent, type IncomingSignal } from "./order-intent.ts";

export interface ExecutionDraftEnv {
  DB: D1Database;
  SETUP_SECRET: string;
  ALLOWED_USER_IDS: string;
  ALLOWED_CHAT_IDS: string;
  REAL_TRADING_ENABLED: string;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

function allowed(value: string, list: string): boolean {
  return Boolean(value && list.split(",").map((item) => item.trim()).includes(value));
}

/**
 * Creates an auditable local draft only. It never authenticates to Finam
 * and never places, modifies, or cancels an order.
 */
export async function createExecutionDraft(
  request: Request,
  env: ExecutionDraftEnv,
  suppliedSecret: string | null
): Promise<Response> {
  if (!env.SETUP_SECRET || suppliedSecret !== env.SETUP_SECRET) return json({ error: "Unauthorized" }, 401);
  if (env.REAL_TRADING_ENABLED === "true") {
    return json({ error: "Draft endpoint is locked while real trading flag is enabled; use the reviewed execution workflow" }, 423);
  }

  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid draft payload" }, 400);
  const input = body as Record<string, unknown>;
  const userId = typeof input.telegramUserId === "string" ? input.telegramUserId : "";
  const chatId = typeof input.telegramChatId === "string" ? input.telegramChatId : "";
  if (!allowed(userId, env.ALLOWED_USER_IDS) || !allowed(chatId, env.ALLOWED_CHAT_IDS)) {
    return json({ error: "Telegram user or chat is not allowlisted" }, 403);
  }

  try {
    const intent = prepareExecutionIntent(input.signal as IncomingSignal);
    const id = crypto.randomUUID();
    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO execution_intents
       (id, telegram_user_id, telegram_chat_id, instrument, instrument_type, side, quantity,
        status, signal_created_at, idempotency_key, source_signal_id, order_type, signal_price,
        limit_price, stop_loss, take_profit, time_in_force, signal_payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, userId, chatId, intent.instrument, intent.instrumentType, intent.side, intent.quantity,
      intent.signalCreatedAt, intent.sourceSignalId, intent.sourceSignalId, intent.orderType,
      intent.signalPrice, intent.limitPrice, intent.stopLoss, intent.takeProfit, intent.timeInForce,
      JSON.stringify(intent)
    ).run();

    const saved = await env.DB.prepare(
      "SELECT id, status FROM execution_intents WHERE idempotency_key = ?"
    ).bind(intent.sourceSignalId).first<{ id: string; status: string }>();
    if (!saved) return json({ error: "Draft persistence failed" }, 500);

    await env.DB.prepare(
      "INSERT INTO execution_audit (intent_id, event_type, actor_telegram_user_id, details_json) VALUES (?, ?, ?, ?)"
    ).bind(saved.id, "draft_created_or_duplicate", userId, JSON.stringify({
      sourceSignalId: intent.sourceSignalId,
      duplicate: (result.meta?.changes ?? 0) === 0,
      brokerSubmission: "not_implemented"
    })).run();

    return json({
      ok: true,
      draftId: saved.id,
      status: saved.status,
      duplicate: (result.meta?.changes ?? 0) === 0,
      brokerSubmissionImplemented: false,
      realTradingEnabled: false
    }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid signal";
    return json({ error: message }, 400);
  }
}
