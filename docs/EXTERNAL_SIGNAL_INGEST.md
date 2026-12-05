# External MOEX signal intake (preview only)

The Worker accepts informational stock/futures signals from the MOEX External Signal Hub.

## Endpoint

- Method: `POST`
- Path: `/ingest/external-signal`
- Header: `X-Signal-Ingest-Secret: <dedicated shared secret>`
- Content type: `application/json`

The sender is expected to use the exact endpoint URL:

`https://moex-finam-manual-execution.vkazarin763.workers.dev/ingest/external-signal`

## Cloudflare configuration

After reviewing and merging the Worker PR, add a new Worker secret named `SIGNAL_INGEST_SECRET` in the Cloudflare dashboard. Generate a long random value and store it only in Cloudflare. Add the same value as the GitHub Actions repository secret `FINAM_WORKER_SIGNAL_SECRET` in `vkazarin763-cloud/moex-portfolio-system`.

Do not reuse `BOT_TOKEN`, `WEBHOOK_SECRET`, `SETUP_SECRET`, or `FINAM_API_SECRET`. Never paste the value into chat, source code, workflow YAML, or logs.

The source workflow contains the public endpoint URL and reads only the shared secret from GitHub Actions Secrets. Until the secret is configured on both sides, forwarding is skipped and existing Telegram signal delivery continues unchanged.

## Accepted payload

The sender supplies the source signal ID, public source URL, publication timestamp, qualified MOEX stock/futures instrument (including `@FORTS` contracts), LONG/SHORT direction, horizon/timeframe, entry/stop/target metadata, and the source filter score/decision. The Worker validates the schema and rejects signals older than 72 hours, future timestamps, unsupported instruments, malformed IDs, and invalid prices. If the source has no publication timestamp, collection time is used for freshness validation.

## Delivery and safety

- D1 stores each source signal ID with a unique key; successful deliveries are idempotent.
- Telegram delivery is restricted to the configured `ALLOWED_CHAT_IDS`.
- The Worker posts a preview card only. It does not create an execution intent or order.
- It does not call Finam, request quotes, submit/cancel/replace orders, or create SL/TP orders.
- Multi-leg options are excluded by the source query and are not accepted by this stock/futures preview contract.
- `REAL_TRADING_ENABLED=false` remains unchanged and `/health` continues to report `orderSubmissionImplemented:false`.

A successful intake response means the preview message was delivered to Telegram; it does not mean a trade was opened.
