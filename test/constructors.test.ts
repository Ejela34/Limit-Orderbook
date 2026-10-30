import { describe, expect, test } from "vitest";
import { canMatch, Orderbook } from "../src/classes";
//import { addOrder, canMatch, getSummary, makeOrderbook, viewTopOrders } from "../src/constructor";
import { Clock, Order, Summary, Transaction } from "../src/types";

// tests for makeOrderbook

describe("makeOrderbook", () => {
	test("creates an empty orderbook with the given name", () => {
		const result = new Orderbook("Test Orderbook");

		expect(result).toEqual({
			name: "Test Orderbook",
			bids: [],
			asks: [],
			transactions: [],
			now: Date.now,
			nextOrderId: 1,
		});
	});
});

describe("addOrder", () => {
	test("add a valid order to an order book", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		const result = testOrderbook.addOrder("bid", 100, 10);

		expect(result).toEqual({ ok: true, value: { id: 1, transactions: [] } });
	});
	test("check that IDs go up", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		testOrderbook.addOrder("bid", 100, 10);
		const result = testOrderbook.addOrder("bid", 100, 10);

		expect(result).toEqual({ ok: true, value: { id: 2, transactions: [] } });
	});
	test("check that a valid order is actually added", () => {
		const time = 1000;
		const clock: Clock = () => time;
		const testOrderbook = new Orderbook("Test Orderbook", clock);
		testOrderbook.addOrder("bid", 100, 10);
		const result = testOrderbook;
		expect(result).toEqual({
			name: "Test Orderbook",
			bids: [{ id: 1, type: "bid", price: 100, quantity: 10, value: 1000, timestamp: time }],
			asks: [],
			transactions: [],
			now: clock,
			nextOrderId: 2,
		});
	});
	test("check that an invalid order does not change the order book", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		testOrderbook.addOrder("bid", -100, 10);
		const result = testOrderbook;
		expect(result).toEqual({
			name: "Test Orderbook",
			bids: [],
			asks: [],
			transactions: [],
			now: Date.now,
			nextOrderId: 1,
		});
	});
	test("check invalid price", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		const result = testOrderbook.addOrder("bid", 0, 10);
		expect(result).toEqual({ ok: false, error: "Price must be greater than 0" });
	});
	test("check invalid quantity", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		const result = testOrderbook.addOrder("bid", 100, 0);
		expect(result).toEqual({ ok: false, error: "Quantity must be a positive integer" });
	});
});

describe("getSummary", () => {
	test("empty orderbook", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		const result = testOrderbook.getSummary();
		expect(result).toEqual({ ok: false, error: "No bid orders in the book" });
	});
	test("normal orderbook", () => {
		const time = 1000;
		const testOrderbook = new Orderbook("Test Orderbook", () => time);
		testOrderbook.addOrder("bid", 10, 1);
		testOrderbook.addOrder("bid", 12, 1);
		testOrderbook.addOrder("bid", 2, 10);
		testOrderbook.addOrder("ask", 11, 10);
		const result = testOrderbook.getSummary();
		expect(result).toEqual({
			ok: true,
			value: {
				asksQuantity: 9,
				asksTotalPrice: 99,
				bestAsk: {
					id: 4,
					price: 11,
					quantity: 9,
					timestamp: 1000,
					type: "ask",
					value: 99,
				},
				bestBid: {
					id: 1,
					price: 10,
					quantity: 1,
					timestamp: 1000,
					type: "bid",
					value: 10,
				},
				bidsQuantity: 11,
				bidsTotalPrice: 30,
			},
		});
	});
});

const sampleBid: Order = { id: 1, type: "bid", price: 100, quantity: 1, value: 100, timestamp: 0 };
const sampleAsk: Order = { id: 1, type: "ask", price: 100, quantity: 1, value: 100, timestamp: 0 };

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
		const testOrderbook = new Orderbook("Test Orderbook");
		const result = testOrderbook.viewTopOrders("bid", 0);
		expect(result).toEqual({ ok: false, error: "count must be a positive integer" });
	});
	test("invalid count 2", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		const result = testOrderbook.viewTopOrders("bid", 3.4);
		expect(result).toEqual({ ok: false, error: "count must be a positive integer" });
	});
	test("count greater", () => {
		const time = 1000;
		const testOrderbook = new Orderbook("Test Orderbook", () => time);
		testOrderbook.addOrder("bid", 10, 1);
		const result = testOrderbook.viewTopOrders("bid", 3);
		expect(result).toEqual({
			ok: true,
			value: [{ id: 1, type: "bid", price: 10, quantity: 1, value: 10, timestamp: time }],
		});
	});
	test("count same", () => {
		const time = 1000;
		const testOrderbook = new Orderbook("Test Orderbook", () => time);
		testOrderbook.addOrder("bid", 10, 1);
		const result = testOrderbook.viewTopOrders("bid", 1);
		expect(result).toEqual({
			ok: true,
			value: [{ id: 1, type: "bid", price: 10, quantity: 1, value: 10, timestamp: time }],
		});
	});
	test("count smaller", () => {
		const time = 1000;
		const testOrderbook = new Orderbook("Test Orderbook", () => time);
		testOrderbook.addOrder("bid", 10, 1);
		testOrderbook.addOrder("bid", 12, 1);
		const result = testOrderbook.viewTopOrders("bid", 1);
		expect(result).toEqual({
			ok: true,
			value: [{ id: 2, type: "bid", price: 12, quantity: 1, value: 12, timestamp: 1000 }],
		});
	});
	test("count smaller 2", () => {
		const time = 1000;
		const testOrderbook = new Orderbook("Test Orderbook", () => time);
		testOrderbook.addOrder("bid", 10, 1);
		testOrderbook.addOrder("bid", 12, 1);
		testOrderbook.addOrder("bid", 2, 10);
		const result = testOrderbook.viewTopOrders("bid", 2);
		expect(result).toEqual({
			ok: true,
			value: [
				{ id: 2, type: "bid", price: 12, quantity: 1, value: 12, timestamp: 1000 },
				{ id: 1, type: "bid", price: 10, quantity: 1, value: 10, timestamp: 1000 },
			],
		});
	});
});
