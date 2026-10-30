import { Result } from "./result";
import { Clock, Order, OrderbookData, OrderType, Summary, Transaction } from "./types";

export class Orderbook {
	public readonly name: string;
	private readonly bids: Order[];
	private readonly asks: Order[];
	private readonly transactions: Transaction[];

	/**
	 *
	 * @param name The name of the orderbook
	 * @param now The function that will be used for time, Date.now by default, can input custom functions for testing.
	 */
	public constructor(
		name: string,
		private now: Clock = Date.now,
	) {
		this.name = name;
		this.bids = [];
		this.asks = [];
		this.transactions = [];
		this.now = now;
	}

	/**
	 * Adds a new order to the book
	 *
	 * Invariants:
	 *
	 * price > 0
	 * quantity > 0 and a full number
	 *
	 * @param type bid or ask
	 * @param price minimum sell ask or maximum bid
	 * @param quantity
	 * @returns void, or an error message if the invariants are broken
	 */
	public addOrder(type: OrderType, price: number, quantity: number): Result<void, string> {
		if (price <= 0) {
			return { ok: false, error: "Price must be greater than 0" };
		}
		if (quantity <= 0 || !Number.isInteger(quantity)) {
			return { ok: false, error: "Quantity must be a positive integer" };
		}
		const newOrder: Order = {
			type: type,
			price: price,
			quantity: quantity,
			value: price * quantity,
			timestamp: this.now(),
		};
		if (type === "bid") {
			this.bids.push(newOrder);
			return { ok: true, value: undefined };
		}
		if (type === "ask") {
			this.asks.push(newOrder);
			return { ok: true, value: undefined };
		} else {
			return { ok: false, error: "Type must be 'bid' or 'ask'" };
		}
	}

	/**
	 * Returns the top n bid or ask orders in the book
	 *
	 * @param side
	 * @param count
	 * @returns the top orders, or an error message
	 */
	public viewTopOrders(side: OrderType, count: number): Result<Order[], string> {
		if (count <= 0 || !Number.isInteger(count)) {
			return { ok: false, error: "count must be a positive integer" };
		} else {
			if (side === "bid") {
				const bidSorted = this.bids.toSorted((a: Order, b: Order) => b.price - a.price);
				if (count >= bidSorted.length) {
					return { ok: true, value: bidSorted };
				}
				return { ok: true, value: bidSorted.slice(0, count) };
			} else {
				const askSorted = this.asks.toSorted((a: Order, b: Order) => a.price - b.price);
				if (count >= askSorted.length) {
					return { ok: true, value: askSorted };
				}
				return { ok: true, value: askSorted.slice(0, count) };
			}
		}
	}

	/**
	 * Creates a summary of the orderbook, including best bid and ask, total quantities and prices.
	 */
	public getSummary(): Result<Summary, string> {
		if (this.bids.length === 0) {
			return { ok: false, error: "No bid orders in the book" };
		}
		if (this.asks.length === 0) {
			return { ok: false, error: "No ask orders in the book" };
		}

		const bestBid = this.bids.reduce((best, current) => {
			if (current.price > best.price) {
				return current;
			} else if (current.price === best.price && current.timestamp < best.timestamp) {
				return current;
			} else {
				return best;
			}
		}, this.bids[0]);

		const bestAsk = this.asks.reduce((best, current) => {
			if (current.price < best.price) {
				return current;
			} else if (current.price === best.price && current.timestamp < best.timestamp) {
				return current;
			} else {
				return best;
			}
		}, this.asks[0]);

		const bidsQuantity = this.bids.reduce((total, current) => total + current.quantity, 0);
		const asksQuantity = this.asks.reduce((total, current) => total + current.quantity, 0);
		const bidsTotalPrice = this.bids.reduce((total, current) => total + current.value, 0);
		const asksTotalPrice = this.asks.reduce((total, current) => total + current.value, 0);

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

	public toJSON(): OrderbookData {
		return {
			version: 1,
			name: this.name,
			bids: this.bids.map((o) => ({ ...o })),
			asks: this.asks.map((o) => ({ ...o })),
			transactions: this.transactions.map((t) => ({ bid: { ...t.bid }, ask: { ...t.ask } })),
		};
	}

	public static fromData(data: OrderbookData, now: Clock = Date.now): Orderbook {
		const book = new Orderbook(data.name, now);
		for (const o of data.bids) book.bids.push({ ...o });
		for (const o of data.asks) book.asks.push({ ...o });
		for (const t of data.transactions) book.transactions.push({ bid: { ...t.bid }, ask: { ...t.ask } });
		return book;
	}
}

/**
 * Return true if the price can match the order.
 *
 * Preconditions:
 * Price is a positive number
 *
 * @param toMatch the order to match
 * @param price the price
 * @returns boolean
 */
export function canMatch(toMatch: Order, price: number): Result<boolean, string> {
	if (price <= 0) {
		return { ok: false, error: "Price has to be greater than 0" };
	}
	if (toMatch.type === "bid") {
		return { ok: true, value: price <= toMatch.price };
	} else {
		return { ok: true, value: price >= toMatch.price };
	}
}
