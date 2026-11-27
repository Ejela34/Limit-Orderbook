/** biome-ignore-all lint/complexity/noExcessiveLinesPerFunction: <They are annoying, I want longer functions> */
import { Result } from "./result";
import { AddOrderOptions, AddOrderResult, AddOrderStatus, Clock, Order, OrderbookData, OrderType, Summary, Transaction, TIFs, TIF } from "./types";

export class Orderbook {
	public readonly name: string;
	private readonly bids: Order[];
	private readonly asks: Order[];
	private readonly transactions: Transaction[];
	private nextOrderId: number;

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
		this.nextOrderId = 1;
	}

	/**
	 * Adds a new order to the book and matches it, if possible, with an order from the opposite side.
	 *
	 * Matching: the opposite side is walked in priority order (best price first,
	 * then earliest id). Each order the new one can match trades at the RESTING
	 * order's price, for the smaller of the two remaining quantities. Matching
	 * stops when the new order is filled or the next order can't match. Whatever
	 * quantity is left rests on the book.
	 *
	 * Invariants:
	 *
	 * price > 0
	 * quantity > 0 and a full number
	 *
	 * @param type bid or ask
	 * @param price minimum sell ask or maximum bid
	 * @param quantity
	 * @returns the new order's id and the trades it caused, or an error message if the invariants are broken
	 */
	public addOrder(type: OrderType, price: number, quantity: number, opts: AddOrderOptions = {}): Result<AddOrderResult, string> {
		if (!Number.isFinite(price) || price <= 0) {
			return { ok: false, error: "Price must be greater than 0" };
		}
		if (quantity <= 0 || !Number.isInteger(quantity))
			return { ok: false, error: "Quantity must be a positive integer" };

		const tif = opts.timeInForce ?? "GTC"
		const now = this.now()

		if (tif === "GTD") {
			if (opts.expiresAt === undefined || !Number.isFinite(opts.expiresAt) || opts.expiresAt <= now) {
				return { ok: false, error: "GTD orders need an expiresAt in the future" };
			}
		} else if (opts.expiresAt !== undefined) {
				return {ok: false, error: "expiresAt is only allowed with GTD"}
		}

		this.expireOrders(now)

		const incoming: Order = { 
			id: this.nextOrderId, 
			type: type, 
			price: price, 
			quantity: quantity, 
			value: price * quantity, 
			timestamp: this.now(),
			timeInForce: tif,
			...(tif === "GTD" ? { expiresAt: opts.expiresAt } : {}),
		};

		this.nextOrderId += 1;

		const own = type === "bid" ? this.bids : this.asks;
		const opposite = type === "bid" ? this.asks : this.bids;
		const made: Transaction[] = [];

		if (tif === "FOK" && availableLiquidity(incoming, opposite) < quantity ) {
			return {ok: true, value: { id: incoming.id, transactions: [], status: "cancelled"}}
		} 


		for (const resting of opposite.toSorted(byPriority)) {
			if (incoming.quantity === 0) break;
			const matches = canMatch(incoming, resting.price);
			if (!matches.ok || !matches.value) {
				break;
			}
			const traded = Math.min(incoming.quantity, resting.quantity);
			made.push({
				bidId: type === "bid" ? incoming.id : resting.id,
				askId: type === "ask" ? incoming.id : resting.id,
				price: resting.price,
				quantity: traded,
				timestamp: this.now(),
			});
			fill(incoming, traded);
			fill(resting, traded);
		}

		removeFilled(opposite);

		const rests = incoming.quantity > 0 && (tif === "GTD" || tif === "GTC")
		if (rests) own.push(incoming)

		for (const transaction of made) {
			this.transactions.push(transaction);
		}

		let status: AddOrderStatus;
		if (incoming.quantity === 0) status = "filled";
		else if (rests) status = "resting"
		else status = made.length > 0 ? "partially cancelled" : "cancelled"

		return { ok: true, value: { id: incoming.id, transactions: made, status: status } };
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
	 * Cancels an open order. Orders that are fully filled are no longer open.
	 *
	 * @param id the id of the order to cancel
	 * @returns the cancelled order (with its remaining quantity), or an error if no open order has that id
	 */
	public cancelOrder(id: number): Result<Order, string> {
		for (const side of [this.bids, this.asks]) {
			const index = side.findIndex((order: Order): boolean => order.id === id);
			if (index >= 0) {
				const [removed] = side.splice(index, 1);
				return { ok: true, value: removed };
			}
		}
		return { ok: false, error: "No open order with id " + id };
	}

	/**
	 * @returns copies of every trade made so far, oldest first
	 */
	public viewTransactions(): Transaction[] {
		return this.transactions.map((transaction: Transaction): Transaction => ({ ...transaction }));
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
			nextOrderId: this.nextOrderId,
			bids: this.bids.map((o) => ({ ...o })),
			asks: this.asks.map((o) => ({ ...o })),
			transactions: this.transactions.map((t: Transaction): Transaction => ({ ...t })),
		};
	}

	public static fromData(data: OrderbookData, now: Clock = Date.now): Orderbook {
		const book = new Orderbook(data.name, now);
		book.nextOrderId = data.nextOrderId
		for (const o of data.bids) book.bids.push({ ...o, timeInForce: o.timeInForce ?? "GTC" });
		for (const o of data.asks) book.asks.push({ ...o, timeInForce: o.timeInForce ?? "GTC" });
		for (const t of data.transactions) book.transactions.push({ ...t });
		return book;
	}

	/** Removes every resting order whose expiresAt has passed. */
	public expireOrders(now: number): void {
		for (const side of [this.bids, this.asks]) {
			for (let i = side.length - 1; i >= 0; i--) {
				const e = side[i].expiresAt;
				if (e !== undefined && e <= now) side.splice(i, 1);
			}
		}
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

/**
 * Orders the book's priority: best price first, then earliest id.
 * Both orders must be on the same side.
 */
export function byPriority(a: Order, b: Order): number {
	if (a.price !== b.price) {
		return a.type === "bid" ? b.price - a.price : a.price - b.price;
	}
	return a.id - b.id;
}

/**
 * Reduces an order's remaining quantity after a trade, keeping value in sync.
 */
export function fill(order: Order, traded: number): void {
	order.quantity -= traded;
	order.value = order.price * order.quantity;
}

/**
 * Removes every fully filled order (quantity 0) from the array, in place.
 */
export function removeFilled(orders: Order[]): void {
	for (let i = orders.length - 1; i >= 0; i--) {
		if (orders[i].quantity === 0) {
			orders.splice(i, 1);
		}
	}
}

/**
 * Outputs the quantity that can be matched.
 */
export function availableLiquidity(incoming: Order, opposite: Order[]): number {
	let liquidity = 0
	for (const order of opposite.toSorted(byPriority)) {
		const m = canMatch(order, incoming.price)
		if ( !m.ok || !m.value) break
		liquidity += order.quantity
	}
	return liquidity
}

export function isTif(raw: string): raw is TIF {
	return (TIFs as readonly string[]).includes(raw)
}