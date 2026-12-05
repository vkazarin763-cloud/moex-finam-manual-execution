# Security model

## Non-negotiable safeguards

1. Real order placement remains disabled unless explicitly enabled in the Cloudflare environment.
2. Never place an order from an incoming signal alone.
3. Require a preview followed by a separate confirmation action.
4. Bind every pending intent to the initiating Telegram user and chat.
5. Reject expired signals and stale quotes before confirmation.
6. Use a unique idempotency key and a database uniqueness constraint to prevent duplicate submissions.
7. Record intent creation, preview, confirmation, submission, rejection, and cancellation in the audit log.
8. Keep Finam credentials, Telegram bot token, webhook secret, and allowlists in Cloudflare Worker Secrets/variables, never in Git.
9. Do not log authorization headers, tokens, account credentials, or full secret-bearing provider responses.
10. Keep this service separate from the portfolio signal generator and virtual trading system.

## Current implementation boundary

The current Worker only exposes a health endpoint and a restricted Telegram webhook scaffold. It does not contain a Finam client and cannot submit, amend, or cancel brokerage orders.

## Before enabling order placement

- Verify the current official Finam API specification and account permissions.
- Validate instrument identifiers, lot sizes, quantity precision, side mapping, and order types.
- Implement price freshness checks and explicit order preview.
- Require a second confirmation bound to a one-time intent.
- Test failure, timeout, retry, duplicate callback, and ambiguous provider response cases.
- Keep real execution disabled during all initial deployment and integration tests.
