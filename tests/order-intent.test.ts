import test from "node:test";
import assert from "node:assert/strict";
import { prepareExecutionIntent, type IncomingSignal } from "../src/order-intent.ts";

const base: IncomingSignal = {
  sourceSignalId: "signal-20261205-001",
  instrument: "SBER@MISX",
  instrumentType: "stock",
  direction: "LONG",
  orderType: "limit",
  quantity: 2,
  signalPrice: "278.50",
  limitPrice: "278.40",
  stopLoss: "270.00",
  takeProfit: "295.00",
  timeInForce: "day",
  signalCreatedAt: "2026-12-05T19:00:00Z"
};

test("prepares a LONG limit signal as a buy-side draft without broker calls", () => {
  const result = prepareExecutionIntent(base);
  assert.deepEqual(result, {
    sourceSignalId: base.sourceSignalId,
    instrument: "SBER@MISX",
    instrumentType: "stock",
    side: "buy",
    orderType: "limit",
    quantity: 2,
    signalPrice: "278.50",
    limitPrice: "278.40",
    stopLoss: "270.00",
    takeProfit: "295.00",
    timeInForce: "day",
    signalCreatedAt: base.signalCreatedAt,
    status: "draft",
    validationStatus: "valid"
  });
});

test("maps SHORT to sell and checks inverse SL/TP relationships", () => {
  const result = prepareExecutionIntent({
    ...base, direction: "SHORT", signalPrice: "100", limitPrice: "99",
    stopLoss: "105", takeProfit: "90"
  });
  assert.equal(result.side, "sell");
});

test("requires limit price for limit orders and rejects it for market orders", () => {
  assert.throws(() => prepareExecutionIntent({ ...base, limitPrice: null }), /limitPrice is required/);
  assert.throws(() => prepareExecutionIntent({ ...base, orderType: "market" }), /limitPrice must be omitted/);
  const market = prepareExecutionIntent({ ...base, orderType: "market", limitPrice: null });
  assert.equal(market.limitPrice, null);
});

test("rejects malformed symbols, fractional quantities and invalid prices", () => {
  assert.throws(() => prepareExecutionIntent({ ...base, instrument: "SBER" }), /qualified exchange symbol/);
  assert.throws(() => prepareExecutionIntent({ ...base, quantity: 1.5 }), /whole number/);
  assert.throws(() => prepareExecutionIntent({ ...base, stopLoss: "0" }), /positive decimal/);
});

test("rejects SL/TP placed on the wrong side of the reference price", () => {
  assert.throws(() => prepareExecutionIntent({ ...base, stopLoss: "280" }), /stopLoss is on the wrong side/);
  assert.throws(() => prepareExecutionIntent({ ...base, takeProfit: "270" }), /takeProfit is on the wrong side/);
});
