import { Result } from "./result";
import { Orderbook, order, orderType, summary, transaction } from "./types";

/**
 * Makes a new empty orderbook
 *
 * @param name the name of the orderbook
 * @return Orderbook
 */
export function makeOrderbook(name: string): Orderbook {
	return { name: name, bids: [], asks: [], transactions: [] };
}

/**
 * Create a new order
 *
 * Enforces the following invariants:
 * price > 0
 * quantity > 0 and a full number
 * timestamp >= 0 and a full number
 *
 */
export function addOrder(
	orderbook: Orderbook,
	type: orderType,
	price: number,
	quantity: number,
	timestamp: number,
): Result<void, string> {
	if (price <= 0) {
		return { ok: false, error: "Price must be greater than 0" };
	}
	if (quantity <= 0 || !Number.isInteger(quantity)) {
		return { ok: false, error: "Quantity must be a positive integer" };
	}
	if (timestamp < 0 || !Number.isInteger(timestamp)) {
		return { ok: false, error: "Timestamp must be a non-negative integer" };
	}
	const order: order = { type: type, price: price, quantity: quantity, value: price * quantity, timestamp: timestamp };
	if (type === "bid") {
		orderbook.bids.push(order);
		return { ok: true, value: undefined };
	}
	if (type === "ask") {
		orderbook.asks.push(order);
		return { ok: true, value: undefined };
	} else {
		return { ok: false, error: "Type must be 'bid' or 'ask'" };
	}
}

/**
 * Creates a summary of the orderbook, including best bid and ask, total quantities and prices.
 */
export function getSummary(orderbook: Orderbook): Result<summary, string> {
	if (orderbook.bids.length === 0) {
		return { ok: false, error: "No bid orders in the book" };
	}
	if (orderbook.asks.length === 0) {
		return { ok: false, error: "No ask orders in the book" };
	}

	const bestBid = orderbook.bids.reduce((best, current) => {
		if (current.price > best.price) {
			return current;
		} else if (current.price === best.price && current.timestamp < best.timestamp) {
			return current;
		} else {
			return best;
		}
	}, orderbook.bids[0]);

	const bestAsk = orderbook.asks.reduce((best, current) => {
		if (current.price < best.price) {
			return current;
		} else if (current.price === best.price && current.timestamp < best.timestamp) {
			return current;
		} else {
			return best;
		}
	}, orderbook.asks[0]);

	// Finding bids quantity
	const bidsQuantity = orderbook.bids.reduce((total, current) => total + current.quantity, 0);

	// Finding asks quantity
	const asksQuantity = orderbook.asks.reduce((total, current) => total + current.quantity, 0);

	// Finding bids total price
	const bidsTotalPrice = orderbook.bids.reduce((total, current) => total + current.value, 0);

	// Finding asks total price
	const asksTotalPrice = orderbook.asks.reduce((total, current) => total + current.value, 0);

	// Returning summary
	return {
		ok: true,
		value: {
			bestBid: bestBid,
			bestAsk: bestAsk,
			bidsQuantity: bidsQuantity,
			asksQuantity: asksQuantity,
			bidsTotalPrice: bidsTotalPrice,
			asksTotalPrice: asksTotalPrice,
		},
	};
}

/**
 * Return true if the price can match the order.
 *
 * Preconditions:
 * Price is a positive number
 *
 * @param order an order
 * @param price the price
 * @returns boolean
 */
export function canMatch(order: order, price: number): Result<boolean, string> {
	if (price <= 0) {
		return { ok: false, error: "Price has to be greater than 0" };
	}
	if (order.type === "bid") {
		return { ok: true, value: price <= order.price };
	} else {
		return { ok: true, value: price >= order.price };
	}
}

/**
 * Returns the top n bid or ask orders in the book
 */
export function viewTopOrders(orderbook: Orderbook, side: orderType, count: number): Result<order[], string> {
	if (count <= 0 || !Number.isInteger(count)) {
		return { ok: false, error: "count must be a positive integer" };
	} else {
		if (side === "bid") {
			const bidSorted = orderbook.bids.toSorted((a: order, b: order) => b.price - a.price);
			if (count >= bidSorted.length) {
				return { ok: true, value: bidSorted };
			}
			return { ok: true, value: bidSorted.slice(0, count) };
		} else {
			const askSorted = orderbook.asks.toSorted((a: order, b: order) => a.price - b.price);
			if (count >= askSorted.length) {
				return { ok: true, value: askSorted };
			}
			return { ok: true, value: askSorted.slice(0, count) };
		}
	}
}
