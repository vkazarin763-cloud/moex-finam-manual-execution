# Telegram signal → Finam draft parameter contract

## Current milestone

This milestone defines and validates the data contract only. It does not add a Telegram intake route, persist a new live intent, call a Finam order endpoint, or send an order. The existing read-only Finam account inspection is unchanged.

## Normalized signal payload

```json
{
  "sourceSignalId": "signal-20261205-001",
  "instrument": "SBER@MISX",
  "instrumentType": "stock",
  "direction": "LONG",
  "orderType": "limit",
  "quantity": 2,
  "signalPrice": "278.50",
  "limitPrice": "278.40",
  "stopLoss": "270.00",
  "takeProfit": "295.00",
  "timeInForce": "day",
  "signalCreatedAt": "2026-12-05T19:00:00Z"
}
```

- `sourceSignalId`: stable source ID used later for duplicate prevention.
- `instrument`: qualified Finam/MOEX symbol, for example `SBER@MISX`.
- `instrumentType`: `stock` or `future`.
- `direction`: strategy direction `LONG` / `SHORT`; normalized internally to Finam-side concepts `buy` / `sell`.
- `orderType`: `market` or `limit`.
- `quantity`: positive whole number of lots/contracts.
- Prices: decimal strings to avoid binary floating-point serialization.
- `signalPrice`: signal's reference/observed price, not a promise of execution.
- `limitPrice`: required only for a limit order.
- `stopLoss` / `takeProfit`: retained as strategy levels only. They are NOT sent to Finam in this milestone.
- `timeInForce`: broker-neutral `day` or `good_till_cancelled`; mapping to Finam enum must be verified before any submit implementation.
- `signalCreatedAt`: UTC ISO-8601 timestamp.

## Validation

The pure `prepareExecutionIntent` function validates the payload and returns a draft with `status: draft`. It checks required IDs, qualified symbol shape, stock/future type, LONG/SHORT mapping, positive integer quantity, decimal prices, order-type/limit-price consistency, timestamp shape, and SL/TP orientation relative to the available reference price.

This validation is syntactic and structural only. It does not verify instrument existence, lot size, tick size, short-sale permission, market session, quote freshness, buying power, or Finam enum compatibility. Those checks must be added from authoritative instrument/account metadata before any future order submission.

## Safety boundary

- `REAL_TRADING_ENABLED=false` remains unchanged.
- No Finam order API call is added.
- No live order submission, modification, or cancellation is implemented.
- No Telegram signal is treated as an order merely because it passes validation.
- Preview and a separate explicit confirmation remain mandatory future steps.
