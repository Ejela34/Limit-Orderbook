import { isTif, Orderbook } from "../classes";
import { Result } from "../result";
import { fail, type HttpRequest, type HttpResponse, type Route, respond } from "./framework/router";
import { bookPath, saveOrderbook } from "./orderbookpersistence";
import { readJsonFile, writeJsonFile } from "./persistence";
import type { AppService } from "./service";

/**
 * Parses a required query parameter as a finite number. Checks no range.
 *
 * @param {string | undefined} text the raw value, such as `request.query.minHeight`; undefined if absent
 * @param {string} name the parameter's name, used only in the error message
 * @returns {Result<number, string>} the number, or "<name> is required" or
 *   "<name> must be a number, got '<text>'"
 */
function numberParam(text: string | undefined, name: string): Result<number, string> {
	if (text === undefined || text === "") {
		return { ok: false, error: name + " is required" };
	}
	const value = Number(text);
	if (!Number.isFinite(value)) {
		return { ok: false, error: name + " must be a number, got '" + text + "'" };
	}
	return { ok: true, value: value };
}

/**
 * Parses a required query parameter as a whole number. Checks no range.
 *
 * @param {string | undefined} text the raw value, such as `request.query.minHours`; undefined if absent
 * @param {string} name the parameter's name, used only in the error message
 * @returns {Result<number, string>} the number, numberParam's error, or
 *   "<name> must be a whole number, got '<text>'"
 */
function wholeNumberParam(text: string | undefined, name: string): Result<number, string> {
	const parsed = numberParam(text, name);
	if (!parsed.ok) {
		return parsed;
	}
	if (!Number.isInteger(parsed.value)) {
		return { ok: false, error: name + " must be a whole number, got '" + text + "'" };
	}
	return parsed;
}

/**
 * @param {HttpRequest} request "query.type" is the order type, "query.price" is the price for the order, "query.quantity" is the order quantity
 * @param {AppService} service
 * @returns {HttpResponse}
 */
export async function postOrder(request: HttpRequest, service: AppService): Promise<HttpResponse> {
	if (request.query.type !== "bid" && request.query.type !== "ask") return fail(400, "type must be 'bid' or 'ask'");

	const price = numberParam(request.query.price, "price");
	if (!price.ok) return fail(400, price.error);
	const quantity = wholeNumberParam(request.query.quantity, "quantity");
	if (!quantity.ok) return fail(400, quantity.error);

	const rawTif = request.query.timeInForce ?? "GTC"
	if (!isTif(rawTif)) return fail(400, "timeInForce must be one of GTC, GTD, IOC, FOK")

	let expiresAt: number | undefined;
	if (request.query.expiresAt !== undefined) {
		const parsed = wholeNumberParam(request.query.expiresAt, "expiresAt");
		if (!parsed.ok) return fail(400, parsed.error);
		expiresAt = parsed.value;
	}

	const added = service.book.addOrder(request.query.type, price.value, quantity.value, {timeInForce: rawTif, expiresAt: expiresAt});
	if (!added.ok) return fail(400, added.error);

	const saved = await saveOrderbook(bookPath(service.persistDir), service.book);
	if (!saved.ok) return fail(500, saved.error);

	return respond(201, added.value);
}

export function getTopOrders(request: HttpRequest, service: AppService): HttpResponse {
	const found = service.book;
	if (found === undefined) {
		return fail(404, "no book with name '" + request.params.id + "'");
	}

	if (request.query.side !== "bid" && request.query.side !== "ask") return fail(400, "bad side");
	const count = wholeNumberParam(request.query.count, "count");
	if (!count.ok) return fail(400, count.error);
	const result = found.viewTopOrders(request.query.side, count.value);
	if (!result.ok) return fail(400, result.error);
	return respond(200, result.value);
}

/**
 *
 */
export function getSummary(request: HttpRequest, service: AppService): HttpResponse {
	const found = service.book;
	if (found === undefined) {
		return fail(404, "no book with name '" + request.params.id + "'");
	}
	const summary = found.getSummary();
	if (summary.ok) {
		return respond(200, summary.value);
	}
	return fail(400, summary.error);
}

export async function cancelOrder(request: HttpRequest, service: AppService): Promise<HttpResponse> {
	const id = wholeNumberParam(request.params.id, "id");
	if (!id.ok) return fail(400, id.error);
	const cancelled = service.book.cancelOrder(id.value);
	if (!cancelled.ok) return fail(404, cancelled.error);
	const saved = await saveOrderbook(bookPath(service.persistDir), service.book);
	if (!saved.ok) return fail(500, saved.error);
	return respond(200, cancelled.value);
}

export function getTransactions(_request: HttpRequest, service: AppService): HttpResponse {
	return respond(200, service.book.viewTransactions());
}
