import test from "node:test";
import assert from "node:assert/strict";
import { prepareExecutionIntent, type IncomingSignal } from "../src/order-intent.ts";

const base: IncomingSignal = {
  sourceSignalId: "signal-20261206-001",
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
  signalCreatedAt: new Date().toISOString()
};

test("prepares LONG as a buy draft", () => {
  const result = prepareExecutionIntent(base);
  assert.equal(result.side, "buy");
  assert.equal(result.status, "draft");
  assert.equal(result.validationStatus, "valid");
});

test("maps SHORT to sell and validates inverse SL/TP", () => {
  const result = prepareExecutionIntent({ ...base, direction: "SHORT", signalPrice: "100", limitPrice: "99", stopLoss: "105", takeProfit: "90" });
  assert.equal(result.side, "sell");
});

test("requires limit price only for limit orders", () => {
  assert.throws(() => prepareExecutionIntent({ ...base, limitPrice: null }), /limitPrice is required/);
  const market = prepareExecutionIntent({ ...base, orderType: "market", limitPrice: null });
  assert.equal(market.limitPrice, null);
});

test("rejects malformed symbols, fractional quantity and invalid prices", () => {
  assert.throws(() => prepareExecutionIntent({ ...base, instrument: "SBER" }), /qualified exchange symbol/);
  assert.throws(() => prepareExecutionIntent({ ...base, quantity: 1.5 }), /whole number/);
  assert.throws(() => prepareExecutionIntent({ ...base, stopLoss: "0" }), /positive decimal/);
});

test("rejects stale signal timestamps and wrong-side SL/TP", () => {
  assert.throws(() => prepareExecutionIntent({ ...base, signalCreatedAt: "2020-01-01T00:00:00Z" }), /freshness window/);
  assert.throws(() => prepareExecutionIntent({ ...base, stopLoss: "280" }), /stopLoss is on the wrong side/);
  assert.throws(() => prepareExecutionIntent({ ...base, takeProfit: "270" }), /takeProfit is on the wrong side/);
});
