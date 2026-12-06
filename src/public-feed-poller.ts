const PUBLIC_FEED_URL =
  "https://raw.githubusercontent.com/vkazarin763-cloud/moex-portfolio-system/main/data/public_signal_feed.json";

const MAX_FEED_AGE_MS = 20 * 60_000;
const MAX_SIGNAL_AGE_MS = 72 * 60 * 60_000;
const MAX_BATCH_SIZE = 15;

export interface PublicFeedEnv {
  DB: D1Database;
  BOT_TOKEN: string;
  ALLOWED_CHAT_IDS: string;
}

type FeedSignal = {
  signal_id: string;
  instrument: string;
  instrument_type: "stock" | "future";
  direction: "LONG" | "SHORT";
  signal_created_at: string;
  horizon?: string | null;
  timeframe?: string | null;
  entry_price?: number | null;
  stop_price?: number | null;
  target_prices?: number[];
};

type PublicFeed = {
  schema_version: number;
  generated_at: string;
  signal_count: number;
  signals: FeedSignal[];
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });

function parseTime(value: unknown): number | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function positivePrice(value: unknown): boolean {
  return value === undefined || value === null ||
    (typeof value === "number" && Number.isFinite(value) && value > 0);
}

function validateFeedSignal(value: unknown, now: number): FeedSignal | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const signal = value as Record<string, unknown>;
  if (typeof signal.signal_id !== "string" || !/^[a-f0-9]{20}$/i.test(signal.signal_id)) return null;
  if (typeof signal.instrument !== "string" ||
      !/^[A-Z0-9][A-Z0-9._-]{0,39}@(MISX|FORTS|RTSX|RUSX)$/.test(signal.instrument)) return null;
  if (signal.direction !== "LONG" && signal.direction !== "SHORT") return null;
  const suffix = signal.instrument.split("@").pop();
  const expectedType = suffix === "MISX" ? "stock" : "future";
  if (signal.instrument_type !== expectedType) return null;

  const createdAt = parseTime(signal.signal_created_at);
  if (createdAt === null || createdAt > now + 5 * 60_000 ||
      now - createdAt > MAX_SIGNAL_AGE_MS) return null;
  if (!positivePrice(signal.entry_price) || !positivePrice(signal.stop_price)) return null;
  if (signal.target_prices !== undefined &&
      (!Array.isArray(signal.target_prices) || signal.target_prices.length > 10 ||
       !signal.target_prices.every((price) =>
         typeof price === "number" && Number.isFinite(price) && price > 0))) return null;

  for (const key of ["horizon", "timeframe"]) {
    if (signal[key] !== undefined && signal[key] !== null &&
        (typeof signal[key] !== "string" || signal[key].length > 80)) return null;
  }
  return signal as unknown as FeedSignal;
}

function formatSignal(signal: FeedSignal): string {
  const targets = (signal.target_prices ?? []).join(", ") || "не указаны";
  return [
    "📡 НОВЫЙ СИГНАЛ MOEX · ПРЕДПРОСМОТР",
    "",
    `Инструмент: ${signal.instrument}`,
    `Тип: ${signal.instrument_type === "stock" ? "акция" : "фьючерс"}`,
    `Направление: ${signal.direction}`,
    `Время сигнала: ${signal.signal_created_at}`,
    `Горизонт: ${signal.horizon || "не указан"}`,
    `Таймфрейм: ${signal.timeframe || "не указан"}`,
    `Цена из сигнала: ${signal.entry_price ?? "не указана"}`,
    `Stop Loss из сигнала: ${signal.stop_price ?? "не указан"}`,
    `Цели из сигнала: ${targets}`,
    "",
    "Это предварительный сигнал. Рыночная котировка и параметры контракта не проверены.",
    "Заявка не создана. Реальная торговля отключена."
  ].join("\n");
}

async function sendTelegram(env: PublicFeedEnv, chatId: string, text: string): Promise<number | null> {
  const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true })
  });
  const result = await response.json() as {
    ok?: boolean;
    result?: { message_id?: number };
  };
  if (!response.ok || !result.ok) throw new Error("Telegram delivery failed");
  return result.result?.message_id ?? null;
}

export async function pollPublicSignalFeed(env: PublicFeedEnv): Promise<Record<string, number | boolean | string>> {
  if (!env.BOT_TOKEN || !env.ALLOWED_CHAT_IDS.trim()) {
    return { ok: false, error: "Telegram configuration missing", delivered: 0, skipped: 0 };
  }
  const chatId = env.ALLOWED_CHAT_IDS.split(",").map((value) => value.trim()).find(Boolean);
  if (!chatId) return { ok: false, error: "No allowed chat configured", delivered: 0, skipped: 0 };

  let response: Response;
  try {
    response = await fetch(PUBLIC_FEED_URL, {
      headers: { "cache-control": "no-cache" }
    });
  } catch {
    return { ok: false, error: "Public feed fetch failed", delivered: 0, skipped: 0 };
  }
  if (!response.ok) {
    return { ok: false, error: `Public feed HTTP ${response.status}`, delivered: 0, skipped: 0 };
  }

  let feed: PublicFeed;
  try {
    const parsed: unknown = await response.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Public feed JSON invalid", delivered: 0, skipped: 0 };
    }
    feed = parsed as PublicFeed;
  } catch {
    return { ok: false, error: "Public feed JSON invalid", delivered: 0, skipped: 0 };
  }

  const now = Date.now();
  const generatedAt = parseTime(feed.generated_at);
  if (feed.schema_version !== 1 || !Array.isArray(feed.signals) ||
      generatedAt === null || generatedAt > now + 5 * 60_000 ||
      now - generatedAt > MAX_FEED_AGE_MS) {
    return { ok: false, error: "Public feed schema or freshness check failed", delivered: 0, skipped: 0 };
  }

  let delivered = 0;
  let skipped = 0;
  const candidates = feed.signals
    .map((item) => validateFeedSignal(item, now))
    .filter((item): item is FeedSignal => item !== null);
  let attempted = 0;

  try {
  for (const signal of candidates) {
    if (attempted >= MAX_BATCH_SIZE) break;
    const inserted = await env.DB.prepare(
      "INSERT OR IGNORE INTO external_signal_deliveries (source_signal_id, instrument, direction, published_at, status) VALUES (?, ?, ?, ?, 'pending')"
    ).bind(signal.signal_id, signal.instrument, signal.direction, signal.signal_created_at).run();

    const existing = await env.DB.prepare(
      "SELECT status FROM external_signal_deliveries WHERE source_signal_id = ?"
    ).bind(signal.signal_id).first<{ status: string }>();

    if (!existing) {
      skipped += 1;
      continue;
    }
    if ((inserted.meta?.changes ?? 0) === 0 && existing.status === "sent") {
      skipped += 1;
      continue;
    }

    attempted += 1;
    try {
      const messageId = await sendTelegram(env, chatId, formatSignal(signal));
      await env.DB.prepare(
        "UPDATE external_signal_deliveries SET status='sent', telegram_message_id=?, updated_at=CURRENT_TIMESTAMP WHERE source_signal_id=?"
      ).bind(messageId, signal.signal_id).run();
      delivered += 1;
    } catch {
      await env.DB.prepare(
        "UPDATE external_signal_deliveries SET status='failed', updated_at=CURRENT_TIMESTAMP WHERE source_signal_id=?"
      ).bind(signal.signal_id).run();
      skipped += 1;
    }
  }
  } catch {
    return {
      ok: false,
      error: "Signal delivery table unavailable; migration 0003 is required",
      delivered,
      skipped
    };
  }

  return { ok: true, delivered, skipped, candidates: candidates.length };
}
