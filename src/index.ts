import { ingestExternalSignal } from "./signal-ingest.ts";

export interface Env {
  DB: D1Database;
  BOT_TOKEN: string;
  ALLOWED_CHAT_IDS: string;
  SIGNAL_INGEST_SECRET: string;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        ok: true,
        service: "agent-signal-gateway",
        realTradingEnabled: false,
        orderSubmissionImplemented: false
      });
    }
    if (request.method === "POST" && url.pathname === "/ingest/agent-signal") {
      return ingestExternalSignal(
        request,
        env,
        request.headers.get("X-Signal-Ingest-Secret")
      );
    }
    return json({ error: "Not found" }, 404);
  }
};
