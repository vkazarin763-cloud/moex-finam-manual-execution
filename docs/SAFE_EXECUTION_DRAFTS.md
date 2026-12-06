# Safe execution drafts

This milestone adds a protected draft-preparation path, not live trading.

## Endpoint

`POST /admin/order-draft`

Authentication: existing `SETUP_SECRET` in the `X-Setup-Secret` header. No new secret is introduced. The Telegram user and chat IDs in the request must match the existing allowlists.

Payload contains `telegramUserId`, `telegramChatId`, and a `signal` object matching `IncomingSignal` in `src/order-intent.ts`.

## Behavior

- Validates LONG/SHORT, qualified instrument, stock/future type, whole-number lots, positive decimal prices, market/limit consistency, SL/TP orientation and signal freshness (72 hours).
- Converts LONG to buy and SHORT to sell.
- Persists an idempotent `draft` in `execution_intents` and an audit row.
- Repeated source signal IDs return the existing draft rather than creating another.
- Requires existing SETUP_SECRET and allowlisted Telegram identity.
- Returns `brokerSubmissionImplemented: false`.

## Explicit limitations

This does not fetch a live quote, verify Finam instrument metadata, lot size, tick size, short permissions, trading session, available funds or margin. It does not submit, amend, cancel, or attach SL/TP orders at Finam. No Finam order API call exists in this milestone.

Apply migration `0004_execution_draft_parameters.sql` before using the endpoint. Keep `REAL_TRADING_ENABLED=false`. Do not deploy this branch to production until the migration and tests have been reviewed.
