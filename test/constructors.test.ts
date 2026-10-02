import { describe, expect, test } from "vitest";
import { addOrder, canMatch, getSummary, makeOrderbook, viewTopOrders } from "../src/constructor";
import { Orderbook, order, summary, transaction } from "../src/types";

// tests for makeOrderbook

describe("makeOrderbook", () => {
	test("creates an empty orderbook with the given name", () => {
		const result = makeOrderbook("Test Orderbook");

		expect(result).toEqual({
			name: "Test Orderbook",
			bids: [],
			asks: [],
			transactions: [],
		});
	});
});

describe("addOrder", () => {
	test("add a valid order to an order book", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		const result = addOrder(testOrderbook, "bid", 100, 10, 1);

		expect(result).toEqual({ ok: true, value: undefined });
	});
	test("check that a valid order is actually added", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		addOrder(testOrderbook, "bid", 100, 10, 1);
		const result = testOrderbook;
		expect(result).toEqual({
			name: "Test Orderbook",
			bids: [{ type: "bid", price: 100, quantity: 10, value: 1000, timestamp: 1 }],
			asks: [],
			transactions: [],
		});
	});
	test("check that an invalid order does not change the order book", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		addOrder(testOrderbook, "bid", -100, 10, 1);
		const result = testOrderbook;
		expect(result).toEqual({ name: "Test Orderbook", bids: [], asks: [], transactions: [] });
	});
	test("check invalid price", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		const result = addOrder(testOrderbook, "bid", 0, 10, 1);
		expect(result).toEqual({ ok: false, error: "Price must be greater than 0" });
	});
	test("check invalid quantity", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		const result = addOrder(testOrderbook, "bid", 100, 0, 1);
		expect(result).toEqual({ ok: false, error: "Quantity must be a positive integer" });
	});
	test("check invalid timestamp", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		const result = addOrder(testOrderbook, "bid", 100, 10, -1);
		expect(result).toEqual({ ok: false, error: "Timestamp must be a non-negative integer" });
	});
});

describe("getSummary", () => {
	test("empty orderbook", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		const result = getSummary(testOrderbook);
		expect(result).toEqual({ ok: false, error: "No bid orders in the book" });
	});
    test("normal orderbook", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		addOrder(testOrderbook, "bid", 10, 1, 0);
		addOrder(testOrderbook, "bid", 12, 1, 1);
		addOrder(testOrderbook, "bid", 2, 10, 3);
        addOrder(testOrderbook, "ask", 11, 10, 7);
		const result = getSummary(testOrderbook);
		expect(result).toEqual({ ok: true, value: {bestBid: {type: "bid", price: 12, quantity: 1, value: 12, timestamp: 1 } ,bestAsk: {type: "ask", price: 11, quantity: 10, value: 110, timestamp: 7 }, bidsQuantity: 12, asksQuantity: 10, bidsTotalPrice: 42, asksTotalPrice: 110} });
	});
});

const sampleBid: order = { type: "bid", price: 100, quantity: 1, value: 100, timestamp: 0 };
const sampleAsk: order = { type: "ask", price: 100, quantity: 1, value: 100, timestamp: 0 };

describe("canMatch", () => {
	test("above bid", () => {
		const result = canMatch(sampleBid, 101);
		expect(result).toEqual({ ok: true, value: false });
	});
	test("at bid", () => {
		const result = canMatch(sampleBid, 100);
		expect(result).toEqual({ ok: true, value: true });
	});
	test("below bid", () => {
		const result = canMatch(sampleBid, 99);
		expect(result).toEqual({ ok: true, value: true });
	});
	test("above ask", () => {
		const result = canMatch(sampleAsk, 101);
		expect(result).toEqual({ ok: true, value: true });
	});
	test("at ask", () => {
		const result = canMatch(sampleAsk, 100);
		expect(result).toEqual({ ok: true, value: true });
	});
	test("below ask", () => {
		const result = canMatch(sampleAsk, 99);
		expect(result).toEqual({ ok: true, value: false });
	});
	test("invalid price", () => {
		const result = canMatch(sampleAsk, 0);
		expect(result).toEqual({ ok: false, error: "Price has to be greater than 0" });
	});
	test("invalid price 2", () => {
		const result = canMatch(sampleAsk, -1);
		expect(result).toEqual({ ok: false, error: "Price has to be greater than 0" });
	});
});

describe("viewTopOrders", () => {
	test("invalid count 1", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		const result = viewTopOrders(testOrderbook, "bid", 0);
		expect(result).toEqual({ ok: false, error: "count must be a positive integer" });
	});
	test("invalid count 2", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		const result = viewTopOrders(testOrderbook, "bid", 3.4);
		expect(result).toEqual({ ok: false, error: "count must be a positive integer" });
	});
	test("count greater", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		addOrder(testOrderbook, "bid", 10, 1, 0);
		const result = viewTopOrders(testOrderbook, "bid", 3);
		expect(result).toEqual({ ok: true, value: [{ type: "bid", price: 10, quantity: 1, value: 10, timestamp: 0 }] });
	});
	test("count same", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		addOrder(testOrderbook, "bid", 10, 1, 0);
		const result = viewTopOrders(testOrderbook, "bid", 1);
		expect(result).toEqual({ ok: true, value: [{ type: "bid", price: 10, quantity: 1, value: 10, timestamp: 0 }] });
	});
	test("count smaller", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		addOrder(testOrderbook, "bid", 10, 1, 0);
		addOrder(testOrderbook, "bid", 12, 1, 1);
		const result = viewTopOrders(testOrderbook, "bid", 1);
		expect(result).toEqual({ ok: true, value: [{ type: "bid", price: 12, quantity: 1, value: 12, timestamp: 1 }] });
	});
	test("count smaller 2", () => {
		const testOrderbook = makeOrderbook("Test Orderbook");
		addOrder(testOrderbook, "bid", 10, 1, 0);
		addOrder(testOrderbook, "bid", 12, 1, 1);
		addOrder(testOrderbook, "bid", 2, 10, 0);
		const result = viewTopOrders(testOrderbook, "bid", 2);
		expect(result).toEqual({
			ok: true,
			value: [
				{ type: "bid", price: 12, quantity: 1, value: 12, timestamp: 1 },
				{ type: "bid", price: 10, quantity: 1, value: 10, timestamp: 0 },
			],
		});
	});
});
