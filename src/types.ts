export type OrderType = "bid" | "ask";

/**
 * INVARIANT:
 * Price > 0
 * Quantity > 0 and a full number
 * Timestamp >= 0 and a full number
 *
 * Value is price * quantity
 * price is the price for one unit
 */
export type Order = { 
	id: number; 
	type: OrderType; 
	price: number; 
	quantity: number; 
	value: number; 
	timestamp: number
	timeInForce: TIF;
	expiresAt?: number; };

export type Transaction = { bidId: number; askId: number; price: number; quantity: number; timestamp: number };

/**
 * INVARIANT:
 * bestBid is the bid with the highest price
 * bestAsk is the ask with the lowest price
 * bidsQuanity is the sum of the quantities of all bids, so it is always >= 0 and a full number
 * asksQuantity is the sum of the quantities of all asks, so it is always >= 0 and a full number
 * bidsTotalPrice is the sum of the prices of all bids, so it is always >= 0
 * asksTotalPrice is the sum of the prices of all asks, so it is always >= 0
 */
export type Summary = {
	bestBid: Order;
	bestAsk: Order;
	bidsQuantity: number;
	asksQuantity: number;
	bidsTotalPrice: number;
	asksTotalPrice: number;
};

/**
 * Time-in-force (TIF) instructions
 *
 * Day : The order expires at the end of the day
 * GTC, Good till canceled : The order is good untill canceled
 * GTC, Good till date : The order is good untill an expiration date
 * IOC, Immediate or cancel : Fills whatever it can right now
 * FOK, Fill or kill : Fills fully right now, or cancels
 * AON, All or none :  Needs a complete fill but can stay on the book
 *
 */
export type TIF = "GTC" | "GTD" | "IOC" | "FOK"

export const TIFs: readonly TIF[] = ["GTC", "GTD", "IOC", "FOK"]

export type Clock = () => number;

export type OrderbookData = {
	version: number;
	name: string;
	nextOrderId: number;
	bids: Order[];
	asks: Order[];
	transactions: Transaction[];
};

/**
 * What adding an order reports back.
 *
 * id is the id given to the new order
 * transactions are the trades it caused immediately (empty if it just rests on the book)
 */
export type AddOrderResult = { id: number; transactions: Transaction[], status: AddOrderStatus };

export type AddOrderStatus = "filled" | "resting" | "partially cancelled" | "cancelled";

export type AddOrderOptions = { timeInForce?: TIF; expiresAt?: number };
