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
