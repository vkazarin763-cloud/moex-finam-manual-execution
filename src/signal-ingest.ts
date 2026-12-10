export interface SignalIngestEnv {
  DB: D1Database;
  BOT_TOKEN: string;
  ALLOWED_CHAT_IDS: string;
  SIGNAL_INGEST_SECRET: string;
}

export interface AgentMoexSignal {
  origin: "ai_agents";
  signal_id: string;
  source: string;
  source_url: string;
  published_at: string;
  collected_at?: string;
  instrument: string;
  direction: "LONG" | "SHORT";
  horizon?: string | null;
  timeframe?: string | null;
  entry_text?: string | null;
  entry_price?: number | null;
  stop_price?: number | null;
  target_prices?: number[];
  completeness?: string;
  parse_notes?: string[];
  score?: number;
  decision?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });

function allowedChat(chatId: string, list: string): boolean {
  return list.split(",").map((value) => value.trim()).includes(chatId);
}

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64) return false;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return false;
  const age = Date.now() - time;
  return age >= -5 * 60_000 && age <= 72 * 60 * 60_000;
}

function validPrice(value: unknown): value is number | null | undefined {
  return value === undefined || value === null ||
    (typeof value === "number" && Number.isFinite(value) && value > 0);
}

function validateSignal(value: unknown): AgentMoexSignal | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const s = value as Record<string, unknown>;
  if (s.origin !== "ai_agents") return null;
  if (typeof s.signal_id !== "string" || !/^[a-f0-9]{12,64}$/i.test(s.signal_id)) return null;
  if (typeof s.source !== "string" || !s.source.trim() || s.source.length > 80) return null;
  if (typeof s.source_url !== "string" || !s.source_url.startsWith("https://") || s.source_url.length > 1000) return null;
  if (s.published_at !== null && s.published_at !== undefined && !validTimestamp(s.published_at)) return null;
  if ((s.published_at === null || s.published_at === undefined) && !validTimestamp(s.collected_at)) return null;
  if (typeof s.instrument !== "string" || !/^[A-Z0-9][A-Z0-9.-]{0,30}@(MISX|RTSX|RUSX|FORTS)$/.test(s.instrument)) return null;
  if (s.direction !== "LONG" && s.direction !== "SHORT") return null;
  if (!validPrice(s.entry_price) || !validPrice(s.stop_price)) return null;
  if (s.target_prices !== undefined &&
      (!Array.isArray(s.target_prices) || s.target_prices.length > 10 ||
       !s.target_prices.every((v) => typeof v === "number" && Number.isFinite(v) && v > 0))) return null;
  for (const key of ["horizon", "timeframe", "entry_text", "completeness", "decision"]) {
    if (s[key] !== undefined && s[key] !== null &&
        (typeof s[key] !== "string" || s[key].length > 300)) return null;
  }
  if (s.parse_notes !== undefined &&
      (!Array.isArray(s.parse_notes) || s.parse_notes.length > 20 ||
       !s.parse_notes.every((v) => typeof v === "string" && v.length <= 300))) return null;
  if (!s.published_at) s.published_at = s.collected_at;
  return s as unknown as AgentMoexSignal;
}

function formatSignal(s: AgentMoexSignal): string {
  const targets = (s.target_prices ?? []).join(", ") || "не указаны";
  const finamPlan = s.decision === "approved" &&
    Boolean(s.completeness?.includes("Finam quote"));
  const lines = [
    "🤖 СИГНАЛ ИИ-АГЕНТОВ MOEX",
    "",
    `Инструмент: ${s.instrument}`,
    `Направление: ${s.direction}`,
    `Источник: ${s.source}`,
    `Опубликован: ${s.published_at}`,
    `Горизонт: ${s.horizon || "не указан"}`,
    `Таймфрейм: ${s.timeframe || "не указан"}`,
    `Вход: ${s.entry_text || (s.entry_price ?? "не указан")}`,
    `Стоп ${finamPlan ? "(Finam)" : "источника"}: ${s.stop_price ?? "не указан"}`,
    `Цели ${finamPlan ? "(Finam)" : "источника"}: ${targets}`,
    `Полнота: ${s.completeness || "не оценена"}`,
    s.score === undefined ? "" : `Оценка фильтра: ${s.score}/100`,
    s.decision ? `Решение фильтра: ${s.decision}` : "",
    "",
    `Источник: ${s.source_url}`,
    "",
    finamPlan
      ? "Котировка и уровни проверены по Finam на момент сканирования."
      : "Это информационный сигнал, не заявка. Котировка не проверялась.",
    "Это аналитическая информация, не заявка. Реальная торговля отключена."
  ].filter(Boolean);
  return lines.join("\n").slice(0, 3900);
}

export async function ingestExternalSignal(
  request: Request,
  env: SignalIngestEnv,
  suppliedSecret: string | null
): Promise<Response> {
  const expected = env.SIGNAL_INGEST_SECRET;
  if (!expected || suppliedSecret !== expected) return json({ error: "Unauthorized" }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const signal = validateSignal(body);
  if (!signal) return json({ error: "Invalid or stale signal payload" }, 400);

  const chatId = env.ALLOWED_CHAT_IDS.split(",").map((v) => v.trim()).find(Boolean);
  if (!chatId || !allowedChat(chatId, env.ALLOWED_CHAT_IDS)) {
    return json({ error: "No allowed destination configured" }, 503);
  }

  // Keep persistence failures distinct from Telegram failures. D1 exceptions
  // previously escaped this handler and surfaced as opaque Worker HTTP 500s.
  let inserted: D1Result;
  try {
    inserted = await env.DB.prepare(
      "INSERT OR IGNORE INTO external_signal_deliveries (source_signal_id, instrument, direction, published_at, status) VALUES (?, ?, ?, ?, 'pending')"
    ).bind(signal.signal_id, signal.instrument, signal.direction, signal.published_at).run();
  } catch {
    return json({ error: "Signal persistence unavailable", code: "d1_insert_failed" }, 503);
  }

  if ((inserted.meta?.changes ?? 0) === 0) {
    let existing: { status: string } | null;
    try {
      existing = await env.DB.prepare(
        "SELECT status FROM external_signal_deliveries WHERE source_signal_id = ?"
      ).bind(signal.signal_id).first<{ status: string }>();
    } catch {
      return json({ error: "Signal persistence unavailable", code: "d1_lookup_failed" }, 503);
    }

    if (!existing) return json({ error: "Signal persistence failed", code: "d1_row_missing" }, 503);
    if (existing.status !== "failed") {
      return json({ ok: true, duplicate: true });
    }

    // Claim a failed delivery atomically so concurrent retries cannot send twice.
    let retry: D1Result;
    try {
      retry = await env.DB.prepare(
        "UPDATE external_signal_deliveries SET status='pending', updated_at=CURRENT_TIMESTAMP WHERE source_signal_id=? AND status='failed'"
      ).bind(signal.signal_id).run();
    } catch {
      return json({ error: "Signal persistence unavailable", code: "d1_retry_claim_failed" }, 503);
    }
    if ((retry.meta?.changes ?? 0) === 0) {
      return json({ ok: true, duplicate: true });
    }
  }

  if (!env.BOT_TOKEN) return json({ error: "Telegram bot is not configured", code: "telegram_not_configured" }, 503);

  let telegramMessageId: number | null = null;
  try {
    const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: formatSignal(signal), disable_web_page_preview: true })
    });
    const result = await response.json() as { ok?: boolean; result?: { message_id?: number } };
    if (!response.ok || !result.ok) throw new Error("Telegram delivery failed");
    telegramMessageId = result.result?.message_id ?? null;
  } catch {
    try {
      await env.DB.prepare(
        "UPDATE external_signal_deliveries SET status='failed', updated_at=CURRENT_TIMESTAMP WHERE source_signal_id=?"
      ).bind(signal.signal_id).run();
    } catch {
      // Preserve the Telegram failure response; D1 diagnostics are available in Worker logs.
    }
    return json({ error: "Telegram delivery failed", code: "telegram_send_failed" }, 502);
  }

  // A successful Telegram send must not be reported as a failed delivery just
  // because the bookkeeping update failed; the message may already be visible.
  try {
    await env.DB.prepare(
      "UPDATE external_signal_deliveries SET status='sent', telegram_message_id=?, updated_at=CURRENT_TIMESTAMP WHERE source_signal_id=?"
    ).bind(telegramMessageId, signal.signal_id).run();
  } catch {
    return json({ ok: true, delivered: true, duplicate: false, warning: "delivery_record_update_failed" });
  }
  return json({ ok: true, delivered: true, duplicate: false });
}
