import type { AddOrderResult, Order, Transaction } from "../types";

/** One table row, already formatted for display. */
export type OrderRow = { price: string; quantity: string };

/**
 * Formats orders for a bids/asks table, keeping their order.
 */
export function orderRows(orders: Order[]): OrderRow[] {
	return orders.map((order: Order): OrderRow => ({ price: order.price.toFixed(2), quantity: String(order.quantity) }));
}

/**
 * The completed trades as chart data: one label and one price per trade, oldest first.
 */
export function tradePoints(transactions: Transaction[]): { labels: string[]; prices: number[] } {
	return {
		labels: transactions.map((t: Transaction): string => new Date(t.timestamp).toLocaleTimeString()),
		prices: transactions.map((t: Transaction): number => t.price),
	};
}

/**
 * Converts a datetime-local value ("2026-12-01T14:30") to epoch milliseconds.
 *
 * @returns the time, or undefined when the text is empty or not a date
 */
export function expiryToMs(text: string): number | undefined {
	if (text === "") {
		return undefined;
	}
	const ms = new Date(text).getTime();
	return Number.isFinite(ms) ? ms : undefined;
}

/**
 * A one-line description of what happened to a newly placed order.
 */
export function describeResult(result: AddOrderResult): string {
	const trades = result.transactions.length;
	return "Order " + result.id + " " + result.status + " (" + trades + (trades === 1 ? " trade)" : " trades)");
}