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
 * Whether a value is a whole number >= `min`.
 */
function isWhole(value: unknown, min: number): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min;
}

/**
 * Whether a value is a finite number > 0.
 */
function isPositive(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Validates one order from untrusted JSON, enforcing the Order invariants.
 *
 * @param raw the parsed value
 * @param side the side the order must belong to
 * @param where a label such as "bids[3]", used only in error messages
 * @returns the order, or an error naming `where` and what is wrong
 */
export function parseOrder(raw: unknown, side: OrderType, where: string): Result<Order, string> {
	if (typeof raw !== "object" || raw === null) {
		return err(where + " is not an object");
	}
	const o = raw as Record<string, unknown>;
	if (!isWhole(o.id, 1)) {
		return err(where + " has an invalid id");
	}
	if (o.type !== side) {
		return err(where + " must have type '" + side + "'");
	}
	if (!isPositive(o.price)) {
		return err(where + " has an invalid price");
	}
	if (!isWhole(o.quantity, 1)) {
		return err(where + " has an invalid quantity");
	}
	if (!isWhole(o.timestamp, 0)) {
		return err(where + " has an invalid timestamp");
	}
	if (o.value !== o.price * o.quantity) {
		return err(where + " value does not equal price * quantity");
	}
	return ok({ id: o.id, type: side, price: o.price, quantity: o.quantity, value: o.value, timestamp: o.timestamp });
}

/**
 * Validates an array of orders that all belong to one side.
 */
export function parseOrders(raw: unknown, side: OrderType): Result<Order[], string> {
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
 * Validates one transaction from untrusted JSON.
 */
export function parseTransaction(raw: unknown, where: string): Result<Transaction, string> {
	if (typeof raw !== "object" || raw === null) {
		return err(where + " is not an object");
	}
	const t = raw as Record<string, unknown>;
	if (!isWhole(t.bidId, 1) || !isWhole(t.askId, 1)) {
		return err(where + " has an invalid bidId or askId");
	}
	if (!isPositive(t.price)) {
		return err(where + " has an invalid price");
	}
	if (!isWhole(t.quantity, 1)) {
		return err(where + " has an invalid quantity");
	}
	if (!isWhole(t.timestamp, 0)) {
		return err(where + " has an invalid timestamp");
	}
	return ok({ bidId: t.bidId, askId: t.askId, price: t.price, quantity: t.quantity, timestamp: t.timestamp });
}

/**
 * Validates the transactions array.
 */
export function parseTransactions(raw: unknown): Result<Transaction[], string> {
	if (!Array.isArray(raw)) {
		return err("transactions must be an array");
	}
	const transactions: Transaction[] = [];
	for (const [i, item] of raw.entries()) {
		const parsed = parseTransaction(item, "transactions[" + i + "]");
		if (!parsed.ok) {
			return parsed;
		}
		transactions.push(parsed.value);
	}
	return ok(transactions);
}

/**
 * Validates parsed JSON and rebuilds an Orderbook from it. No file access.
 *
 * Also checks the cross-field rules: no two open orders share an id, and
 * nextOrderId is greater than every id in the file (otherwise new orders
 * could be given an id that is already taken).
 *
 * @param raw the parsed JSON value
 * @param now the clock for the rebuilt book, Date.now by default
 * @returns the orderbook, or an error describing the first problem found
 */
export function parseOrderbook(raw: unknown, now: Clock = Date.now): Result<Orderbook, string> {
	if (typeof raw !== "object" || raw === null) return err("saved orderbook is not a JSON object");

	const data = raw as Record<string, unknown>;
	if (data.version !== FORMAT_VERSION) return err("unsupported orderbook file version: " + String(data.version));

	if (typeof data.name !== "string" || data.name === "") return err("orderbook name must be a non-empty string");

	if (!isWhole(data.nextOrderId, 1)) return err("nextOrderId must be a whole number >= 1");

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

	const openIds = new Set<number>();
	for (const order of [...bids.value, ...asks.value]) {
		if (openIds.has(order.id)) {
			return err("duplicate order id " + order.id);
		}
		openIds.add(order.id);
	}
	const highestId = Math.max(
		0,
		...openIds,
		...transactions.value.map((t: Transaction): number => Math.max(t.bidId, t.askId)),
	);
	if (data.nextOrderId <= highestId) {
		return err("nextOrderId must be greater than every order id in the file");
	}

	const orderbookData: OrderbookData = {
		version: FORMAT_VERSION,
		name: data.name,
		nextOrderId: data.nextOrderId,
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
