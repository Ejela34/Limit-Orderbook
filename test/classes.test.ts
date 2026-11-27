import { describe, expect, test } from "vitest";
import { canMatch, Orderbook, byPriority, fill, removeFilled } from "../src/classes";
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

		expect(result).toEqual({ ok: true, value: { id: 1, transactions: [], status: "resting" } });
	});
	test("check that IDs go up", () => {
		const testOrderbook = new Orderbook("Test Orderbook");
		testOrderbook.addOrder("bid", 100, 10);
		const result = testOrderbook.addOrder("bid", 100, 10);

		expect(result).toEqual({ ok: true, value: { id: 2, transactions: [], status: "resting"} });
	});
	test("check that a valid order is actually added", () => {
		const time = 1000;
		const clock: Clock = () => time;
		const testOrderbook = new Orderbook("Test Orderbook", clock);
		testOrderbook.addOrder("bid", 100, 10);
		const result = testOrderbook;
		expect(result).toEqual({
			name: "Test Orderbook",
			bids: [{ id: 1, type: "bid", price: 100, quantity: 10, value: 1000, timestamp: time, timeInForce: "GTC" }],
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
	test("check that a valid order completes a transaction", () => {
		let time = 1000;
		const clock: Clock = () => time;
		const testOrderbook = new Orderbook("Test Orderbook", clock);
		testOrderbook.addOrder("bid", 100, 10);
		time += 100
		testOrderbook.addOrder("ask", 95, 5);
		const result = testOrderbook;
		expect(result).toEqual({
			name: "Test Orderbook",
			bids: [{ id: 1, type: "bid", price: 100, quantity: 5, value: 500, timestamp: 1000, timeInForce: "GTC" }],
			asks: [],
			transactions: [{bidId: 1, askId:2, price: 100, quantity: 5, timestamp: 1100}],
			now: clock,
			nextOrderId: 3,
		});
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
					timeInForce: "GTC"
				},
				bestBid: {
					id: 1,
					price: 10,
					quantity: 1,
					timestamp: 1000,
					type: "bid",
					value: 10,
					timeInForce: "GTC"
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
			value: [{ id: 1, type: "bid", price: 10, quantity: 1, value: 10, timestamp: time, timeInForce: "GTC" }],
		});
	});
	test("count same", () => {
		const time = 1000;
		const testOrderbook = new Orderbook("Test Orderbook", () => time);
		testOrderbook.addOrder("bid", 10, 1);
		const result = testOrderbook.viewTopOrders("bid", 1);
		expect(result).toEqual({
			ok: true,
			value: [{ id: 1, type: "bid", price: 10, quantity: 1, value: 10, timestamp: time, timeInForce: "GTC" }],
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
			value: [{ id: 2, type: "bid", price: 12, quantity: 1, value: 12, timestamp: 1000, timeInForce: "GTC" }],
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
				{ id: 2, type: "bid", price: 12, quantity: 1, value: 12, timestamp: 1000, timeInForce: "GTC" },
				{ id: 1, type: "bid", price: 10, quantity: 1, value: 10, timestamp: 1000, timeInForce: "GTC" },
			],
		});
	});
});

/**
 * Builds an order, filling in sensible defaults so each test only states what it cares about.
 * Keeps `value` consistent with price * quantity unless explicitly overridden.
 */
function makeOrder(overrides: Partial<Order> = {}): Order {
	const base: Order = { id: 1, type: "bid", price: 100, quantity: 1, value: 0, timestamp: 0 };
	const merged = { ...base, ...overrides };
	if (overrides.value === undefined) {
		merged.value = merged.price * merged.quantity;
	}
	return merged;
}
 
describe("byPriority", () => {
	describe("bids (higher price is better)", () => {
		test("higher price sorts first", () => {
			const better = makeOrder({ id: 2, type: "bid", price: 105 });
			const worse = makeOrder({ id: 1, type: "bid", price: 100 });
			expect(byPriority(better, worse)).toBeLessThan(0);
		});
		test("lower price sorts last", () => {
			const better = makeOrder({ id: 2, type: "bid", price: 105 });
			const worse = makeOrder({ id: 1, type: "bid", price: 100 });
			expect(byPriority(worse, better)).toBeGreaterThan(0);
		});
		test("same price: lower id (earlier) sorts first", () => {
			const earlier = makeOrder({ id: 1, type: "bid", price: 100 });
			const later = makeOrder({ id: 2, type: "bid", price: 100 });
			expect(byPriority(earlier, later)).toBeLessThan(0);
			expect(byPriority(later, earlier)).toBeGreaterThan(0);
		});
		test("price outranks id", () => {
			const olderButWorse = makeOrder({ id: 1, type: "bid", price: 90 });
			const newerButBetter = makeOrder({ id: 9, type: "bid", price: 95 });
			expect(byPriority(newerButBetter, olderButWorse)).toBeLessThan(0);
		});
		test("same order compares as equal", () => {
			const order = makeOrder({ id: 3, type: "bid", price: 100 });
			expect(byPriority(order, order)).toBe(0);
		});
	});
 
	describe("asks (lower price is better)", () => {
		test("lower price sorts first", () => {
			const better = makeOrder({ id: 2, type: "ask", price: 95 });
			const worse = makeOrder({ id: 1, type: "ask", price: 100 });
			expect(byPriority(better, worse)).toBeLessThan(0);
		});
		test("higher price sorts last", () => {
			const better = makeOrder({ id: 2, type: "ask", price: 95 });
			const worse = makeOrder({ id: 1, type: "ask", price: 100 });
			expect(byPriority(worse, better)).toBeGreaterThan(0);
		});
		test("same price: lower id (earlier) sorts first", () => {
			const earlier = makeOrder({ id: 1, type: "ask", price: 100 });
			const later = makeOrder({ id: 2, type: "ask", price: 100 });
			expect(byPriority(earlier, later)).toBeLessThan(0);
			expect(byPriority(later, earlier)).toBeGreaterThan(0);
		});
		test("price outranks id", () => {
			const olderButWorse = makeOrder({ id: 1, type: "ask", price: 110 });
			const newerButBetter = makeOrder({ id: 9, type: "ask", price: 105 });
			expect(byPriority(newerButBetter, olderButWorse)).toBeLessThan(0);
		});
		test("same order compares as equal", () => {
			const order = makeOrder({ id: 3, type: "ask", price: 100 });
			expect(byPriority(order, order)).toBe(0);
		});
	});
 
	describe("used as a sort comparator", () => {
		test("sorts a shuffled list of bids into best-first order", () => {
			const bids = [
				makeOrder({ id: 3, type: "bid", price: 100 }),
				makeOrder({ id: 1, type: "bid", price: 90 }),
				makeOrder({ id: 4, type: "bid", price: 110 }),
				makeOrder({ id: 2, type: "bid", price: 100 }),
			];
			expect(bids.toSorted(byPriority).map((o) => o.id)).toEqual([4, 2, 3, 1]);
		});
		test("sorts a shuffled list of asks into best-first order", () => {
			const asks = [
				makeOrder({ id: 3, type: "ask", price: 100 }),
				makeOrder({ id: 1, type: "ask", price: 110 }),
				makeOrder({ id: 4, type: "ask", price: 90 }),
				makeOrder({ id: 2, type: "ask", price: 100 }),
			];
			expect(asks.toSorted(byPriority).map((o) => o.id)).toEqual([4, 2, 3, 1]);
		});
		test("does not depend on the input order", () => {
			const a = makeOrder({ id: 1, type: "ask", price: 100 });
			const b = makeOrder({ id: 2, type: "ask", price: 100 });
			const c = makeOrder({ id: 3, type: "ask", price: 99 });
			expect([a, b, c].toSorted(byPriority)).toEqual([c, a, b]);
			expect([c, b, a].toSorted(byPriority)).toEqual([c, a, b]);
		});
	});
});
 
describe("fill", () => {
	test("reduces the quantity by the traded amount", () => {
		const order = makeOrder({ price: 10, quantity: 5 });
		fill(order, 2);
		expect(order.quantity).toBe(3);
	});
	test("recomputes value from the remaining quantity", () => {
		const order = makeOrder({ price: 10, quantity: 5 });
		fill(order, 2);
		expect(order.value).toBe(30);
	});
	test("a complete fill leaves quantity 0 and value 0", () => {
		const order = makeOrder({ price: 10, quantity: 5 });
		fill(order, 5);
		expect(order.quantity).toBe(0);
		expect(order.value).toBe(0);
	});
	test("repeated fills accumulate", () => {
		const order = makeOrder({ price: 10, quantity: 10 });
		fill(order, 3);
		fill(order, 4);
		expect(order.quantity).toBe(3);
		expect(order.value).toBe(30);
	});
	test("works with a decimal price", () => {
		const order = makeOrder({ price: 2.5, quantity: 4 });
		fill(order, 1);
		expect(order.quantity).toBe(3);
		expect(order.value).toBe(7.5);
	});
	test("a fill of 0 changes nothing", () => {
		const order = makeOrder({ price: 10, quantity: 5 });
		fill(order, 0);
		expect(order.quantity).toBe(5);
		expect(order.value).toBe(50);
	});
	test("leaves every other field alone", () => {
		const order = makeOrder({ id: 7, type: "ask", price: 10, quantity: 5, timestamp: 1234 });
		fill(order, 2);
		expect(order.id).toBe(7);
		expect(order.type).toBe("ask");
		expect(order.price).toBe(10);
		expect(order.timestamp).toBe(1234);
	});
	test("modifies the order in place and returns nothing", () => {
		const order = makeOrder({ price: 10, quantity: 5 });
		const result = fill(order, 1);
		expect(result).toBeUndefined();
	});
});
 
describe("removeFilled", () => {
	test("an empty array stays empty", () => {
		const orders: Order[] = [];
		removeFilled(orders);
		expect(orders).toEqual([]);
	});
	test("no filled orders: nothing is removed", () => {
		const orders = [makeOrder({ id: 1, quantity: 2 }), makeOrder({ id: 2, quantity: 1 })];
		removeFilled(orders);
		expect(orders.map((o) => o.id)).toEqual([1, 2]);
	});
	test("removes a filled order from the middle", () => {
		const orders = [
			makeOrder({ id: 1, quantity: 2 }),
			makeOrder({ id: 2, quantity: 0 }),
			makeOrder({ id: 3, quantity: 4 }),
		];
		removeFilled(orders);
		expect(orders.map((o) => o.id)).toEqual([1, 3]);
	});
	test("removes a filled order from the front", () => {
		const orders = [makeOrder({ id: 1, quantity: 0 }), makeOrder({ id: 2, quantity: 3 })];
		removeFilled(orders);
		expect(orders.map((o) => o.id)).toEqual([2]);
	});
	test("removes a filled order from the end", () => {
		const orders = [makeOrder({ id: 1, quantity: 3 }), makeOrder({ id: 2, quantity: 0 })];
		removeFilled(orders);
		expect(orders.map((o) => o.id)).toEqual([1]);
	});
	test("removes several adjacent filled orders", () => {
		const orders = [
			makeOrder({ id: 1, quantity: 1 }),
			makeOrder({ id: 2, quantity: 0 }),
			makeOrder({ id: 3, quantity: 0 }),
			makeOrder({ id: 4, quantity: 0 }),
			makeOrder({ id: 5, quantity: 1 }),
		];
		removeFilled(orders);
		expect(orders.map((o) => o.id)).toEqual([1, 5]);
	});
	test("removes several non-adjacent filled orders", () => {
		const orders = [
			makeOrder({ id: 1, quantity: 0 }),
			makeOrder({ id: 2, quantity: 1 }),
			makeOrder({ id: 3, quantity: 0 }),
			makeOrder({ id: 4, quantity: 1 }),
			makeOrder({ id: 5, quantity: 0 }),
		];
		removeFilled(orders);
		expect(orders.map((o) => o.id)).toEqual([2, 4]);
	});
	test("all filled: array ends up empty", () => {
		const orders = [makeOrder({ id: 1, quantity: 0 }), makeOrder({ id: 2, quantity: 0 })];
		removeFilled(orders);
		expect(orders).toEqual([]);
	});
	test("modifies the same array in place", () => {
		const orders = [makeOrder({ id: 1, quantity: 0 }), makeOrder({ id: 2, quantity: 1 })];
		const sameArray = orders;
		removeFilled(orders);
		expect(sameArray).toBe(orders);
		expect(sameArray).toHaveLength(1);
	});
	test("keeps the surviving order objects, in their original order, untouched", () => {
		const keepA = makeOrder({ id: 1, quantity: 2 });
		const keepB = makeOrder({ id: 3, quantity: 5 });
		const orders = [keepA, makeOrder({ id: 2, quantity: 0 }), keepB];
		removeFilled(orders);
		expect(orders[0]).toBe(keepA);
		expect(orders[1]).toBe(keepB);
		expect(keepA.quantity).toBe(2);
		expect(keepB.quantity).toBe(5);
	});
});


describe("TIF instructions", () => {
	test("GTD orders disappears at expiration time but not before", () => {
		let time = 1000;
		const clock: Clock = () => time;
		const testOrderbook = new Orderbook("test", clock)
		const result = testOrderbook.addOrder("ask", 10, 10, {timeInForce: "GTD", expiresAt: 1500})

		expect(result).to.deep.equal({ok:true, value: {"id": 1,"status": "resting","transactions": [],}})
		testOrderbook.expireOrders(clock())
		expect(testOrderbook.viewTopOrders("ask", 1)).to.deep.equal({ok: true, value: [{"expiresAt": 1500, "id": 1, "price": 10, "quantity": 10, "timeInForce": "GTD", "timestamp": 1000, "type": "ask", "value": 100,},]})

		time += 500
		testOrderbook.expireOrders(clock())

		expect(testOrderbook.viewTopOrders("ask", 1)).to.deep.equal({ok: true, value: []})
	}),
	test("IOC partially fills and does not stay on the book", () => {
		const time = 1000
		const testOrderbook = new Orderbook("test", () => time)
		testOrderbook.addOrder("bid", 12, 5)
		const result = testOrderbook.addOrder("ask", 10, 10, {timeInForce: "IOC"})

		expect(result).to.deep.equal({ok: true, value: {id: 2, transactions: [{"askId": 2,"bidId": 1,"price": 12,"quantity": 5,"timestamp": 1000,}], status: "partially cancelled"}})
		expect(testOrderbook.viewTopOrders("ask",1)).to.deep.equal({ok:true, value: []})

	}),
	test("FOK fills fully if it can", () => {
		const time = 1000
		const testOrderbook = new Orderbook("test", () => time)
		testOrderbook.addOrder("bid", 12, 10)
		const result = testOrderbook.addOrder("ask", 10, 10, {timeInForce: "FOK"})

		expect(result).to.deep.equal({ok: true, value: {id: 2, transactions: [{"askId": 2,"bidId": 1,"price": 12,"quantity": 10,"timestamp": 1000,}], status: "filled"}})
		expect(testOrderbook.viewTopOrders("ask",1)).to.deep.equal({ok:true, value: []})
	}),
	test("FOK cancels if it can't fill fully", () => {
		const time = 1000
		const testOrderbook = new Orderbook("test", () => time)
		testOrderbook.addOrder("bid", 12, 9)
		const result = testOrderbook.addOrder("ask", 10, 10, {timeInForce: "FOK"})

		expect(result).to.deep.equal({ok: true, value: {id: 2, transactions: [], status: "cancelled"}})
		expect(testOrderbook.viewTopOrders("ask",1)).to.deep.equal({ok:true, value: []})
	})
})