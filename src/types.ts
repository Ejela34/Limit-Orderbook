/**
 * INVARIANT:
 * bids and ask are in chronological order
 */
export type Orderbook = { name: string; bids: order[]; asks: order[]; transactions: transaction[] };

export type orderType = "bid" | "ask";

/**
 * INVARIANT:
 * Price > 0
 * Quantity > 0 and a full number
 * Timestamp >= 0 and a full number
 *
 * Value is price * quantity
 * price is the price for one unit
 */
export type order = { type: orderType; price: number; quantity: number; value: number; timestamp: number };

export type transaction = { bid: order; ask: order };

/**
 * INVARIANT:
 * bestBid is the bid with the highest price
 * bestAsk is the ask with the lowest price
 * bidsQuanity is the sum of the quantities of all bids, so it is always >= 0 and a full number
 * asksQuantity is the sum of the quantities of all asks, so it is always >= 0 and a full number
 * bidsTotalPrice is the sum of the prices of all bids, so it is always >= 0
 * asksTotalPrice is the sum of the prices of all asks, so it is always >= 0
 */
export type summary = {
	bestBid: order;
	bestAsk: order;
	bidsQuantity: number;
	asksQuantity: number;
	bidsTotalPrice: number;
	asksTotalPrice: number;
};
