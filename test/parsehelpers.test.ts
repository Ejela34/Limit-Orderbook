import { describe, expect, test } from "vitest";
import { parseOrder, parseOrders, parseTransaction, parseTransactions } from "../src/server/orderbookpersistence";

const order = (overrides: Record<string, unknown> = {}) => ({
	id: 1,
	type: "bid",
	price: 100,
	quantity: 2,
	value: 200,
	timestamp: 1000,
	timeInForce: "GTC",
	...overrides,
});

const txn = (overrides: Record<string, unknown> = {}) => ({
	bidId: 1,
	askId: 2,
	price: 100,
	quantity: 2,
	timestamp: 1000,
	...overrides,
});

describe("parseOrder", () => {
	test("accepts a valid order", () => {
		expect(parseOrder(order(), "bid", "x")).toEqual({ ok: true, value: order() });
	});
	test("accepts timestamp 0 and a decimal price", () => {
		expect(parseOrder(order({ timestamp: 0, price: 2.5, quantity: 2, value: 5 }), "bid", "x").ok).toBe(true);
	});
	test("drops unknown fields", () => {
		expect(parseOrder(order({ junk: true }), "bid", "x")).toEqual({ ok: true, value: order() });
	});
	test.each([null, "x", 5, undefined])("rejects %s", (raw) => {
		expect(parseOrder(raw, "bid", "x")).toEqual({ ok: false, error: "x is not an object" });
	});
	test.each([
		[{ id: 0 }, "has an invalid id"],
		[{ id: 1.5 }, "has an invalid id"],
		[{ type: "ask" }, "must have type 'bid'"],
		[{ price: 0 }, "has an invalid price"],
		[{ price: -1 }, "has an invalid price"],
		[{ price: Number.POSITIVE_INFINITY }, "has an invalid price"],
		[{ price: "100" }, "has an invalid price"],
		[{ quantity: 0 }, "has an invalid quantity"],
		[{ quantity: 1.5 }, "has an invalid quantity"],
		[{ timestamp: -1 }, "has an invalid timestamp"],
		[{ timestamp: 0.5 }, "has an invalid timestamp"],
		[{ value: 1 }, "value does not equal price * quantity"],
	])("rejects %j", (overrides, message) => {
		expect(parseOrder(order(overrides), "bid", "x")).toEqual({ ok: false, error: "x " + message });
	});
	test("checks the side it is told to expect", () => {
		expect(parseOrder(order({ type: "ask" }), "ask", "x").ok).toBe(true);
		expect(parseOrder(order({ type: "ask" }), "bid", "x").ok).toBe(false);
	});
});

describe("parseOrders", () => {
	test("accepts valid orders and keeps their order", () => {
		const result = parseOrders([order({ id: 2 }), order({ id: 1 })], "bid");
		expect(result).toEqual({ ok: true, value: [order({ id: 2 }), order({ id: 1 })] });
	});
	test("accepts an empty array", () => {
		expect(parseOrders([], "ask")).toEqual({ ok: true, value: [] });
	});
	test.each([
		["bid", "bids"],
		["ask", "asks"],
	] as const)("rejects a non-array for %s", (side, label) => {
		expect(parseOrders({}, side)).toEqual({ ok: false, error: label + " must be an array" });
	});
	test("reports the index of the first bad order", () => {
		const result = parseOrders([order(), order({ id: 2, price: -1 }), order({ id: 3, quantity: 0 })], "bid");
		expect(result).toEqual({ ok: false, error: "bids[1] has an invalid price" });
	});
	test("rejects an order on the wrong side", () => {
		expect(parseOrders([order({ type: "ask" })], "bid")).toEqual({
			ok: false,
			error: "bids[0] must have type 'bid'",
		});
	});
});

describe("parseTransaction", () => {
	test("accepts a valid transaction", () => {
		expect(parseTransaction(txn(), "x")).toEqual({ ok: true, value: txn() });
	});
	test("drops unknown fields", () => {
		expect(parseTransaction(txn({ junk: 1 }), "x")).toEqual({ ok: true, value: txn() });
	});
	test.each([null, "x", 5, undefined])("rejects %s", (raw) => {
		expect(parseTransaction(raw, "x")).toEqual({ ok: false, error: "x is not an object" });
	});
	test.each([
		[{ bidId: 0 }, "has an invalid bidId or askId"],
		[{ askId: 1.5 }, "has an invalid bidId or askId"],
		[{ price: 0 }, "has an invalid price"],
		[{ price: Number.POSITIVE_INFINITY }, "has an invalid price"],
		[{ quantity: 0 }, "has an invalid quantity"],
		[{ quantity: 1.5 }, "has an invalid quantity"],
		[{ timestamp: -1 }, "has an invalid timestamp"],
	])("rejects %j", (overrides, message) => {
		expect(parseTransaction(txn(overrides), "x")).toEqual({ ok: false, error: "x " + message });
	});
});

describe("parseTransactions", () => {
	test("accepts valid transactions and an empty array", () => {
		expect(parseTransactions([txn(), txn({ bidId: 3 })])).toEqual({ ok: true, value: [txn(), txn({ bidId: 3 })] });
		expect(parseTransactions([])).toEqual({ ok: true, value: [] });
	});
	test("rejects a non-array", () => {
		expect(parseTransactions({})).toEqual({ ok: false, error: "transactions must be an array" });
	});
	test("reports the index of the first bad transaction", () => {
		expect(parseTransactions([txn(), txn({ quantity: 0 })])).toEqual({
			ok: false,
			error: "transactions[1] has an invalid quantity",
		});
	});
});