export type SignalDirection = "LONG" | "SHORT";
export type OrderType = "market" | "limit";
export type InstrumentType = "stock" | "future";
export type TimeInForce = "day" | "good_till_cancelled";

export interface IncomingSignal {
  sourceSignalId: string;
  instrument: string;
  instrumentType: InstrumentType;
  direction: SignalDirection;
  orderType: OrderType;
  quantity: number;
  signalPrice?: string | null;
  limitPrice?: string | null;
  stopLoss?: string | null;
  takeProfit?: string | null;
  timeInForce: TimeInForce;
  signalCreatedAt: string;
}

export interface PreparedExecutionIntent {
  sourceSignalId: string;
  instrument: string;
  instrumentType: InstrumentType;
  side: "buy" | "sell";
  orderType: OrderType;
  quantity: number;
  signalPrice: string | null;
  limitPrice: string | null;
  stopLoss: string | null;
  takeProfit: string | null;
  timeInForce: TimeInForce;
  signalCreatedAt: string;
  status: "draft";
  validationStatus: "valid";
}

const DECIMAL = /^(?:0|[1-9]\\d*)(?:\\.\\d+)?$/;
const SYMBOL = /^[A-Z0-9][A-Z0-9._-]{0,39}@[A-Z0-9_-]{2,12}$/;

function optionalPrice(value: string | null | undefined, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (!DECIMAL.test(value) || Number(value) <= 0 || !Number.isFinite(Number(value))) {
    throw new Error(`${field} must be a positive decimal string`);
  }
  return value;
}

/** Pure validation only. This module has no Finam/network dependency. */
export function prepareExecutionIntent(signal: IncomingSignal): PreparedExecutionIntent {
  if (!signal.sourceSignalId.trim() || signal.sourceSignalId.length > 128) {
    throw new Error("sourceSignalId is required and must be at most 128 characters");
  }
  if (!SYMBOL.test(signal.instrument)) throw new Error("instrument must be a qualified exchange symbol");
  if (signal.instrumentType !== "stock" && signal.instrumentType !== "future") {
    throw new Error("instrumentType must be stock or future");
  }
  if (signal.direction !== "LONG" && signal.direction !== "SHORT") {
    throw new Error("direction must be LONG or SHORT");
  }
  if (signal.orderType !== "market" && signal.orderType !== "limit") {
    throw new Error("orderType must be market or limit");
  }
  if (!Number.isSafeInteger(signal.quantity) || signal.quantity <= 0) {
    throw new Error("quantity must be a positive whole number of lots");
  }
  if (signal.timeInForce !== "day" && signal.timeInForce !== "good_till_cancelled") {
    throw new Error("unsupported timeInForce");
  }
  const created = Date.parse(signal.signalCreatedAt);
  if (!Number.isFinite(created) || !/^\\d{4}-\\d{2}-\\d{2}T.*Z$/.test(signal.signalCreatedAt)) {
    throw new Error("signalCreatedAt must be an ISO-8601 UTC timestamp");
  }
  if (created > Date.now() + 5 * 60_000 || created < Date.now() - 72 * 60 * 60_000) {
    throw new Error("signalCreatedAt is outside the accepted freshness window");
  }

  const signalPrice = optionalPrice(signal.signalPrice, "signalPrice");
  const limitPrice = optionalPrice(signal.limitPrice, "limitPrice");
  const stopLoss = optionalPrice(signal.stopLoss, "stopLoss");
  const takeProfit = optionalPrice(signal.takeProfit, "takeProfit");
  if (signal.orderType === "limit" && limitPrice === null) throw new Error("limitPrice is required for a limit order");
  if (signal.orderType === "market" && limitPrice !== null) throw new Error("limitPrice must be omitted for a market order");

  const reference = limitPrice ?? signalPrice;
  if (reference !== null) {
    if (stopLoss !== null && (signal.direction === "LONG" ? Number(stopLoss) >= Number(reference) : Number(stopLoss) <= Number(reference))) {
      throw new Error("stopLoss is on the wrong side of the reference price");
    }
    if (takeProfit !== null && (signal.direction === "LONG" ? Number(takeProfit) <= Number(reference) : Number(takeProfit) >= Number(reference))) {
      throw new Error("takeProfit is on the wrong side of the reference price");
    }
  }

  return {
    sourceSignalId: signal.sourceSignalId,
    instrument: signal.instrument,
    instrumentType: signal.instrumentType,
    side: signal.direction === "LONG" ? "buy" : "sell",
    orderType: signal.orderType,
    quantity: signal.quantity,
    signalPrice,
    limitPrice,
    stopLoss,
    takeProfit,
    timeInForce: signal.timeInForce,
    signalCreatedAt: signal.signalCreatedAt,
    status: "draft",
    validationStatus: "valid"
  };
}
