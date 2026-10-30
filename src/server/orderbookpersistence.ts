import { join } from "node:path";
import { Orderbook } from "../classes";
import { err, ok, type Result } from "../result";
import type { Clock, Order, OrderbookData, OrderType, Transaction } from "../types";
import { readJsonFile, writeJsonFile } from "./persistence";

/** Bump this when the saved format changes, so old files can be migrated or rejected. */
export const FORMAT_VERSION = 1;

/** The file the service's orderbook is saved in, inside its persist directory. */
export function bookPath(persistDir: string): string {
	return join(persistDir, "orderbook.json");
}

/**
 * Validates one order from untrusted JSON, enforcing the Order invariants.
 *
 * @param raw the parsed value
 * @param side the side the order must belong to
 * @param where a label such as "bids[3]", used only in error messages
 * @returns the order, or an error naming `where` and what is wrong
 */
function parseOrder(raw: unknown, side: OrderType, where: string): Result<Order, string> {
	if (typeof raw !== "object" || raw === null) {
		return err(where + " is not an object");
	}
	const o = raw as Record<string, unknown>;
	if (o.type !== side) {
		return err(where + " must have type '" + side + "'");
	}
	if (typeof o.price !== "number" || !Number.isFinite(o.price) || o.price <= 0) {
		return err(where + " has an invalid price");
	}
	if (typeof o.quantity !== "number" || !Number.isInteger(o.quantity) || o.quantity <= 0) {
		return err(where + " has an invalid quantity");
	}
	if (typeof o.timestamp !== "number" || !Number.isInteger(o.timestamp) || o.timestamp < 0) {
		return err(where + " has an invalid timestamp");
	}
	if (o.value !== o.price * o.quantity) {
		return err(where + " value does not equal price * quantity");
	}
	return ok({ type: side, price: o.price, quantity: o.quantity, value: o.value, timestamp: o.timestamp });
}

/**
 * Validates an array of orders that all belong to one side.
 */
function parseOrders(raw: unknown, side: OrderType): Result<Order[], string> {
	const label = side + "s";
	if (!Array.isArray(raw)) {
		return err(label + " must be an array");
	}
	const orders: Order[] = [];
	for (const [i, item] of raw.entries()) {
		const parsed = parseOrder(item, side, label + "[" + i + "]");
		if (!parsed.ok) {
			return parsed;
		}
		orders.push(parsed.value);
	}
	return ok(orders);
}

/**
 * Validates the transactions array: each entry is a { bid, ask } pair of valid orders.
 */
function parseTransactions(raw: unknown): Result<Transaction[], string> {
	if (!Array.isArray(raw)) {
		return err("transactions must be an array");
	}
	const transactions: Transaction[] = [];
	for (const [i, item] of raw.entries()) {
		if (typeof item !== "object" || item === null) {
			return err("transactions[" + i + "] is not an object");
		}
		const t = item as Record<string, unknown>;
		const bid = parseOrder(t.bid, "bid", "transactions[" + i + "].bid");
		if (!bid.ok) {
			return bid;
		}
		const ask = parseOrder(t.ask, "ask", "transactions[" + i + "].ask");
		if (!ask.ok) {
			return ask;
		}
		transactions.push({ bid: bid.value, ask: ask.value });
	}
	return ok(transactions);
}

/**
 * Validates parsed JSON and rebuilds an Orderbook from it. No file access.
 *
 * @param raw the parsed JSON value
 * @param now the clock for the rebuilt book, Date.now by default
 * @returns the orderbook, or an error describing the first problem found
 */
export function parseOrderbook(raw: unknown, now: Clock = Date.now): Result<Orderbook, string> {
	if (typeof raw !== "object" || raw === null) {
		return err("saved orderbook is not a JSON object");
	}
	const data = raw as Record<string, unknown>;
	if (data.version !== FORMAT_VERSION) {
		return err("unsupported orderbook file version: " + String(data.version));
	}
	if (typeof data.name !== "string" || data.name === "") {
		return err("orderbook name must be a non-empty string");
	}
	const bids = parseOrders(data.bids, "bid");
	if (!bids.ok) {
		return bids;
	}
	const asks = parseOrders(data.asks, "ask");
	if (!asks.ok) {
		return asks;
	}
	const transactions = parseTransactions(data.transactions);
	if (!transactions.ok) {
		return transactions;
	}
	const orderbookData: OrderbookData = {
		version: FORMAT_VERSION,
		name: data.name,
		bids: bids.value,
		asks: asks.value,
		transactions: transactions.value,
	};
	return ok(Orderbook.fromData(orderbookData, now));
}

/**
 * Loads an orderbook from a JSON file.
 *
 * A missing file is not an error: it gives a fresh empty book called `name`,
 * which is what you want on the first run of the server.
 *
 * @param path the file to read
 * @param name the name for a new book when there is no file yet
 * @param now the clock for the book, Date.now by default
 * @returns the loaded or new book, or an error if the file is unreadable or invalid
 */
export async function loadOrderbook(
	path: string,
	name: string,
	now: Clock = Date.now,
): Promise<Result<Orderbook, string>> {
	const raw = await readJsonFile(path);
	if (!raw.ok) {
		return raw;
	}
	if (raw.value === undefined) {
		return ok(new Orderbook(name, now));
	}
	const parsed = parseOrderbook(raw.value, now);
	if (!parsed.ok) {
		return err(path + ": " + parsed.error);
	}
	return parsed;
}

/**
 * Saves an orderbook to a JSON file, creating the directory if needed.
 *
 * @param path the file to write
 * @param book the book to save
 * @returns ok once written, or an error from the write
 */
export async function saveOrderbook(path: string, book: Orderbook): Promise<Result<void, string>> {
	return await writeJsonFile(path, book.toJSON());
}