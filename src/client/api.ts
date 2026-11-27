import { err, ok, type Result } from "../result";
import type { AddOrderResult, Order, OrderType, TIF, Transaction } from "../types";

/** The function requests are sent with: the browser's fetch, or a fake in tests. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** What the form collects for a new order. expiresAt is epoch ms, only for GTD. */
export type NewOrder = {
	type: OrderType;
	price: number;
	quantity: number;
	timeInForce: TIF;
	expiresAt?: number;
};

/**
 * Sends one request and turns the outcome into a Result.
 *
 * @param fetchLike the function to send the request with
 * @param url the path and query string
 * @param init the fetch options (method)
 * @returns the parsed JSON body, or the server's error message, or a
 *   description of a network / parsing failure
 */
async function call<T>(fetchLike: FetchLike, url: string, init?: RequestInit): Promise<Result<T, string>> {
	let response: Response;
	try {
		response = await fetchLike(url, init);
	} catch (error) {
		return err("could not reach the server: " + String(error));
	}
	let body: unknown;
	try {
		body = await response.json();
	} catch {
		return err("the server sent an unreadable response (status " + response.status + ")");
	}
	if (!response.ok) {
		if (typeof body === "object" && body !== null && "error" in body) {
			return err(String(body.error));
		}
		return err("request failed with status " + response.status);
	}
	return ok(body as T);
}

/**
 * POST /postorder
 */
export function postOrder(fetchLike: FetchLike, order: NewOrder): Promise<Result<AddOrderResult, string>> {
	let url =
		"/postorder?type=" +
		encodeURIComponent(order.type) +
		"&price=" +
		encodeURIComponent(String(order.price)) +
		"&quantity=" +
		encodeURIComponent(String(order.quantity)) +
		"&timeInForce=" +
		encodeURIComponent(order.timeInForce);
	if (order.expiresAt !== undefined) {
		url += "&expiresAt=" + encodeURIComponent(String(order.expiresAt));
	}
	return call<AddOrderResult>(fetchLike, url, { method: "POST" });
}

/**
 * GET /toporders
 */
export function getTopOrders(fetchLike: FetchLike, side: OrderType, count: number): Promise<Result<Order[], string>> {
	return call<Order[]>(fetchLike, "/toporders?side=" + side + "&count=" + count);
}

/**
 * DELETE /orders/:id
 */
export function cancelOrder(fetchLike: FetchLike, id: string): Promise<Result<Order, string>> {
	return call<Order>(fetchLike, "/orders/" + encodeURIComponent(id), { method: "DELETE" });
}

/**
 * GET /transactions
 */
export function getTransactions(fetchLike: FetchLike): Promise<Result<Transaction[], string>> {
	return call<Transaction[]>(fetchLike, "/transactions");
}