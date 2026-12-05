# Finam API reference (verified baseline)

Source: official Finam Trade REST API documentation  
https://api.finam.ru/docs/rest/

The documentation identifies the service as REST 2.0 with base URL `https://api.finam.ru`.

## Authentication

- `POST /v1/sessions`
- Request body includes `secret` (Finam API token); the schema also lists `source_app_id`.
- The returned JWT is used as `Authorization: Bearer <token>`.

The API token and JWT must exist only in Cloudflare Worker Secrets/runtime memory. Never log or commit them.

## Order endpoints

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

The Worker currently has no Finam client and cannot place or cancel orders. `REAL_TRADING_ENABLED` remains `false`.
