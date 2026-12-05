# MOEX Finam Manual Execution

A separate Telegram-to-Finam manual execution service. This repository is intentionally isolated from `moex-portfolio-system`.

## Safety status

- Real order placement is **disabled by default**.
- No order endpoint is implemented in this initial scaffold.
- No automatic execution from incoming signals.
- No credentials or tokens belong in Git.
- Telegram access must be restricted by both user ID and chat ID.
- A real order must eventually require a preview and a second, explicit confirmation.
- Virtual trading and signal generation remain in their existing repository and are not modified here.

## Planned architecture

- Cloudflare Worker: Telegram webhook and guarded execution workflow.
- Cloudflare D1: pending intents, idempotency keys, order audit log.
- Cloudflare Worker Secrets: Telegram bot token, webhook secret, Finam credentials, allowlisted Telegram IDs.
- GitHub Actions: tests and validation only; not a continuously running service.

## Configuration principles

The first deployment must run in safe/read-only mode. The execution implementation will not be enabled until the current official Finam API contract has been checked and the complete preview/confirm, duplicate-prevention, stale-price, audit, and error-handling paths have tests.

Never commit secrets, account identifiers, access tokens, or real trading credentials.


## Finam read-only connection check

The first Finam integration step is deliberately read-only.

Configure these values as **Cloudflare Worker Secrets** (Production):
- `FINAM_API_SECRET` — API token (secret key) created in the Finam Trade API portal.

The `source_app_id` field is optional in the standard authentication flow and is not required for this initial connection. Finam documents it as an application-source identifier; it is relevant for application-specific API limit arrangements, not a second credential every user must locate.

Do not put either value in Git, GitHub workflow files, Telegram, or chat messages. The existing `SETUP_SECRET` remains required to call the protected admin endpoint.

After the Worker has been deployed with these secrets, send a POST request to `/admin/finam-check` with the header `X-Setup-Secret: <SETUP_SECRET>`. The endpoint authenticates with Finam, requests session details, and reads each accessible account. It returns only account identifiers, account type/status, and position counts; it never returns the Finam session token or credential values.

This endpoint does **not** place, modify, or cancel orders. No order-submission code is included. `REAL_TRADING_ENABLED=false` remains unchanged.

Official API reference: https://api.finam.ru/docs/grpc/
