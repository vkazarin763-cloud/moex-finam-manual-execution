# Finam API reference (verified baseline)

Sources:
- Official Finam Trade REST API documentation: https://api.finam.ru/docs/rest/
- Official Finam Trade gRPC/API documentation: https://api.finam.ru/docs/grpc/

The service uses REST 2.0 with base URL `https://api.finam.ru`.

## Authentication and the readonly flag

- `POST /v1/sessions` accepts `secret` and optional `source_app_id`.
- The returned JWT is used as `Authorization: Bearer <token>`.
- `POST /v1/sessions/details` returns `account_ids`, `expires_at`, market-data permissions, and `readonly`.
- Finam defines `readonly` as whether the session and trading accounts in the token are marked read-only.

The authentication request schema does not expose a `readonly` request parameter. Therefore, a response of `readonly: false` must be treated as a broker-issued session that is **not marked read-only**; the Worker must not infer that the credential is restricted. The setting cannot be changed by simply changing the local response handling. Confirm the API-key permission settings with Finam or issue a separately restricted credential if Finam provides that option.

The current Worker has no order-submission, order-modification, or cancellation implementation. Keep the Finam API secret only in Cloudflare Worker Secrets/runtime memory. Never log or commit it.

## Read account snapshot

- `GET /v1/accounts/{account_id}` returns account type/status, `equity`, `unrealized_profit`, `positions`, `cash`, and portfolio margin information.
- Position fields include symbol, quantity, average/current price, daily P&L, and unrealized P&L.

The current integration uses this GET endpoint only and returns a limited snapshot. It does not call any order endpoint.

## Order endpoints (documented, not implemented)

- List orders: `GET /v1/accounts/{account_id}/orders`
- Place exchange order: `POST /v1/accounts/{account_id}/orders`
- Get one order: `GET /v1/accounts/{account_id}/orders/{order_id}`
- Cancel order: `DELETE /v1/accounts/{account_id}/orders/{order_id}`
- Separate SL/TP endpoint: `POST /v1/accounts/{account_id}/sltp-orders`

## Place-order request fields documented by Finam

- `symbol`
- `quantity` as an object containing `value`
- `side` enum
- `type` enum
- `time_in_force` enum
- `limit_price` as an object containing `value` when required
- `stop_price` and `stop_condition` for stop-market / stop-limit orders
- `client_order_id` is supported, maximum 20 characters
- `valid_before` for conditional stop orders
- `comment`, maximum 128 characters

The official example uses `SBER@MISX`, `SIDE_BUY`, `ORDER_TYPE_LIMIT`, `TIME_IN_FORCE_DAY`, and a decimal string in `limit_price.value`.

## Implementation restrictions

This reference is not sufficient to safely activate trading by itself. Before coding the submit path, verify the full enum definitions and quantity/price precision rules against the current OpenAPI schema and instrument metadata. Add explicit handling for stock versus futures contracts, lot size, tick size, and short-selling permissions.

SL/TP submission is intentionally out of scope for the first order-placement milestone. Do not send signal SL/TP levels to Finam until their semantics and the account/instrument behavior are independently validated.

`REAL_TRADING_ENABLED=false` remains mandatory. Do not add order-submission code or enable real trading as part of read-only account inspection.
