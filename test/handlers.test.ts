import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { Orderbook } from "../src/classes";
import { dispatch, type HttpMethod, type HttpResponse } from "../src/server/framework/router";
import { bookPath, loadOrderbook } from "../src/server/orderbookpersistence";
import { routes } from "../src/server/routes";
import type { AppService } from "../src/server/service";

/**
 * The name of the query parameter GET /toporders reads the side from.
 * Change this if your handler uses "side" instead.
 */
const SIDE_PARAM = "type";

const TIME = 1000;
const tempDirs: string[] = [];

/**
 * Builds a fresh service: an empty book with a fake clock, saving into its own temp directory.
 */
async function makeService(): Promise<AppService> {
	const dir = await mkdtemp(join(tmpdir(), "orderbook-test-"));
	tempDirs.push(dir);
	return { name: "test-service", persistDir: dir, book: new Orderbook("Test Orderbook", () => TIME) };
}

afterEach(async () => {
	for (const dir of tempDirs.splice(0)) {
		await rm(dir, { recursive: true, force: true });
	}
});

/** Sends one request through the real route table, the way the server would. */
function call(service: AppService, method: HttpMethod, url: string): Promise<HttpResponse> {
	return dispatch(routes, service, method, url, undefined);
}

/** POSTs an order. */
function postOrder(service: AppService, type: string, price: number | string, quantity: number | string): Promise<HttpResponse> {
	return call(service, "POST", `/postorder?type=${type}&price=${price}&quantity=${quantity}`);
}

describe("GET /health", () => {
	test("reports ok and the service name", async () => {
		const service = await makeService();
		const response = await call(service, "GET", "/health");
		expect(response).toEqual({ status: 200, body: { ok: true, service: "test-service" } });
	});
});

describe("routing", () => {
	test("unknown path is a 404", async () => {
		const service = await makeService();
		const response = await call(service, "GET", "/nope");
		expect(response.status).toBe(404);
	});
	test("known path with the wrong method is a 404", async () => {
		const service = await makeService();
		const response = await call(service, "GET", "/postorder?type=bid&price=100&quantity=1");
		expect(response.status).toBe(404);
	});
});

describe("POST /postorder", () => {
	test("a valid order that rests on the book gets id 1 and no transactions", async () => {
		const service = await makeService();
		const response = await postOrder(service, "bid", 100, 10);
		expect(response).toEqual({ status: 201, body: { id: 1, transactions: [] } });
	});

	test("ids go up with each order", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 10);
		const second = await postOrder(service, "bid", 100, 10);
		expect(second.body).toEqual({ id: 2, transactions: [] });
	});

	test("the order really ends up on the book", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 10);
		const response = await call(service, "GET", `/toporders?side=bid&count=5`);
		expect(response.body).toEqual([{ id: 1, type: "bid", price: 100, quantity: 10, value: 1000, timestamp: TIME }]);
	});

	test("a crossing order trades at the resting price and reports the transaction", async () => {
		const service = await makeService();
		await postOrder(service, "ask", 100, 5);
		const response = await postOrder(service, "bid", 105, 3);
		expect(response).toEqual({
			status: 201,
			body: {
				id: 2,
				transactions: [{ bidId: 2, askId: 1, price: 100, quantity: 3, timestamp: TIME }],
			},
		});
	});

	test("a partial fill leaves the remainder of the resting order on the book", async () => {
		const service = await makeService();
		await postOrder(service, "ask", 100, 5);
		await postOrder(service, "bid", 105, 3);
		const response = await call(service, "GET", `/toporders?side=ask&count=5`);
		expect(response.body).toEqual([{ id: 1, type: "ask", price: 100, quantity: 2, value: 200, timestamp: TIME }]);
	});

	test("saves the book to disk", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 10);
		const loaded = await loadOrderbook(bookPath(service.persistDir), "unused");
		expect(loaded.ok).toBe(true);
		if (loaded.ok) {
			expect(loaded.value.viewTopOrders("bid", 5)).toEqual({
				ok: true,
				value: [{ id: 1, type: "bid", price: 100, quantity: 10, value: 1000, timestamp: TIME }],
			});
		}
	});

	test("a failed save is a 500", async () => {
		const service = await makeService();
		// Point persistDir at a regular file, so nothing can be written inside it.
		const blocker = join(service.persistDir, "not-a-directory");
		await writeFile(blocker, "x");
		service.persistDir = blocker;
		const response = await postOrder(service, "bid", 100, 10);
		expect(response.status).toBe(500);
		expect(response.body).toEqual({ error: expect.any(String) });
	});

	describe("rejects bad input with a 400 and the standard error body", () => {
		test("missing type", async () => {
			const service = await makeService();
			const response = await call(service, "POST", "/postorder?price=100&quantity=1");
			expect(response).toEqual({ status: 400, body: { error: expect.any(String) } });
		});
		test("type that is neither bid nor ask", async () => {
			const service = await makeService();
			const response = await postOrder(service, "buy", 100, 1);
			expect(response).toEqual({ status: 400, body: { error: expect.any(String) } });
		});
		test("missing price", async () => {
			const service = await makeService();
			const response = await call(service, "POST", "/postorder?type=bid&quantity=1");
			expect(response).toEqual({ status: 400, body: { error: "price is required" } });
		});
		test("non-numeric price", async () => {
			const service = await makeService();
			const response = await postOrder(service, "bid", "abc", 1);
			expect(response).toEqual({ status: 400, body: { error: "price must be a number, got 'abc'" } });
		});
		test("price of zero", async () => {
			const service = await makeService();
			const response = await postOrder(service, "bid", 0, 1);
			expect(response.status).toBe(400);
			expect(response.body).toEqual({ error: expect.stringContaining("Price") });
		});
		test("negative price", async () => {
			const service = await makeService();
			const response = await postOrder(service, "bid", -5, 1);
			expect(response.status).toBe(400);
			expect(response.body).toEqual({ error: expect.stringContaining("Price") });
		});
		test("missing quantity", async () => {
			const service = await makeService();
			const response = await call(service, "POST", "/postorder?type=bid&price=100");
			expect(response).toEqual({ status: 400, body: { error: "quantity is required" } });
		});
		test("fractional quantity", async () => {
			const service = await makeService();
			const response = await postOrder(service, "bid", 100, 1.5);
			expect(response).toEqual({ status: 400, body: { error: "quantity must be a whole number, got '1.5'" } });
		});
		test("quantity of zero", async () => {
			const service = await makeService();
			const response = await postOrder(service, "bid", 100, 0);
			expect(response.status).toBe(400);
			expect(response.body).toEqual({ error: expect.stringContaining("Quantity") });
		});
	});

	test("a rejected order does not change the book or consume an id", async () => {
		const service = await makeService();
		await postOrder(service, "bid", -5, 1);
		const top = await call(service, "GET", `/toporders?side=bid&count=5`);
		expect(top.body).toEqual([]);
		const next = await postOrder(service, "bid", 100, 1);
		expect(next.body).toEqual({ id: 1, transactions: [] });
	});
});

describe("DELETE /orders/:id", () => {
	test("cancels an open order and returns it", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 10);
		const response = await call(service, "DELETE", "/orders/1");
		expect(response).toEqual({
			status: 200,
			body: { id: 1, type: "bid", price: 100, quantity: 10, value: 1000, timestamp: TIME },
		});
	});

	test("the order is gone from the book afterwards", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 10);
		await call(service, "DELETE", "/orders/1");
		const top = await call(service, "GET", `/toporders?side=bid&count=5`);
		expect(top.body).toEqual([]);
	});

	test("only the cancelled order is removed", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 1);
		await postOrder(service, "bid", 90, 1);
		await call(service, "DELETE", "/orders/1");
		const top = await call(service, "GET", `/toporders?side=bid&count=5`);
		expect(top.body).toEqual([{ id: 2, type: "bid", price: 90, quantity: 1, value: 90, timestamp: TIME }]);
	});

	test("an unknown id is a 404", async () => {
		const service = await makeService();
		const response = await call(service, "DELETE", "/orders/99");
		expect(response).toEqual({ status: 404, body: { error: "No open order with id 99" } });
	});

	test("cancelling the same order twice is a 404 the second time", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 10);
		await call(service, "DELETE", "/orders/1");
		const second = await call(service, "DELETE", "/orders/1");
		expect(second.status).toBe(404);
	});

	test("a fully filled order can no longer be cancelled", async () => {
		const service = await makeService();
		await postOrder(service, "ask", 100, 5);
		await postOrder(service, "bid", 100, 5);
		const response = await call(service, "DELETE", "/orders/1");
		expect(response.status).toBe(404);
	});

	test("a partially filled order is cancelled with its remaining quantity", async () => {
		const service = await makeService();
		await postOrder(service, "ask", 100, 5);
		await postOrder(service, "bid", 100, 3);
		const response = await call(service, "DELETE", "/orders/1");
		expect(response).toEqual({
			status: 200,
			body: { id: 1, type: "ask", price: 100, quantity: 2, value: 200, timestamp: TIME },
		});
	});

	test("a non-numeric id is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "DELETE", "/orders/abc");
		expect(response).toEqual({ status: 400, body: { error: "id must be a number, got 'abc'" } });
	});

	test("a fractional id is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "DELETE", "/orders/1.5");
		expect(response).toEqual({ status: 400, body: { error: "id must be a whole number, got '1.5'" } });
	});

	test("saves the book to disk", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 10);
		await call(service, "DELETE", "/orders/1");
		const loaded = await loadOrderbook(bookPath(service.persistDir), "unused");
		expect(loaded.ok).toBe(true);
		if (loaded.ok) {
			expect(loaded.value.viewTopOrders("bid", 5)).toEqual({ ok: true, value: [] });
		}
	});
});

describe("GET /toporders", () => {
	test("an empty book gives an empty list", async () => {
		const service = await makeService();
		const response = await call(service, "GET", `/toporders?side=bid&count=3`);
		expect(response).toEqual({ status: 200, body: [] });
	});

	test("bids come back best (highest) price first, limited by count", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 90, 1);
		await postOrder(service, "bid", 95, 1);
		await postOrder(service, "bid", 100, 1);
		const response = await call(service, "GET", `/toporders?side=bid&count=2`);
		expect(response.status).toBe(200);
		expect((response.body as { id: number }[]).map((o) => o.id)).toEqual([3, 2]);
	});

	test("asks come back best (lowest) price first", async () => {
		const service = await makeService();
		await postOrder(service, "ask", 110, 1);
		await postOrder(service, "ask", 105, 1);
		await postOrder(service, "ask", 120, 1);
		const response = await call(service, "GET", `/toporders?side=ask&count=3`);
		expect((response.body as { id: number }[]).map((o) => o.id)).toEqual([2, 1, 3]);
	});

	test("equal prices come back in id order", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 1);
		await postOrder(service, "bid", 100, 1);
		const response = await call(service, "GET", `/toporders?side=bid&count=2`);
		expect((response.body as { id: number }[]).map((o) => o.id)).toEqual([1, 2]);
	});

	test("a count bigger than the book returns everything", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 1);
		const response = await call(service, "GET", `/toporders?side=bid&count=50`);
		expect(response.body).toHaveLength(1);
	});

	test("bad side is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "GET", `/toporders?side=buy&count=3`);
		expect(response).toEqual({ status: 400, body: { error: expect.any(String) } });
	});

	test("missing side is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "GET", "/toporders?count=3");
		expect(response).toEqual({ status: 400, body: { error: expect.any(String) } });
	});

	test("missing count is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "GET", `/toporders?side=bid`);
		expect(response).toEqual({ status: 400, body: { error: "count is required" } });
	});

	test("fractional count is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "GET", `/toporders?side=bid&count=2.5`);
		expect(response).toEqual({ status: 400, body: { error: "count must be a whole number, got '2.5'" } });
	});

	test("count of zero is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "GET", `/toporders?side=bid&count=0`);
		expect(response).toEqual({ status: 400, body: { error: "count must be a positive integer" } });
	});
});

describe("GET /summary", () => {
	test("an empty book is a 400", async () => {
		const service = await makeService();
		const response = await call(service, "GET", "/summary");
		expect(response).toEqual({ status: 400, body: { error: "No bid orders in the book" } });
	});

	test("a book with only bids is a 400", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 90, 1);
		const response = await call(service, "GET", "/summary");
		expect(response).toEqual({ status: 400, body: { error: "No ask orders in the book" } });
	});

	test("a book with both sides reports best orders and totals", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 90, 2);
		await postOrder(service, "ask", 110, 3);
		const response = await call(service, "GET", "/summary");
		expect(response).toEqual({
			status: 200,
			body: {
				bestBid: { id: 1, type: "bid", price: 90, quantity: 2, value: 180, timestamp: TIME },
				bestAsk: { id: 2, type: "ask", price: 110, quantity: 3, value: 330, timestamp: TIME },
				bidsQuantity: 2,
				asksQuantity: 3,
				bidsTotalPrice: 180,
				asksTotalPrice: 330,
			},
		});
	});

	test("reflects trades: filled quantity leaves the summary", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 90, 5);
		await postOrder(service, "ask", 110, 5);
		await postOrder(service, "bid", 110, 2); // trades 2 against the ask, at 110
		const response = await call(service, "GET", "/summary");
		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ asksQuantity: 3, asksTotalPrice: 330, bidsQuantity: 5 });
	});
});

describe("GET /transactions", () => {
	test("is empty before any trade", async () => {
		const service = await makeService();
		await postOrder(service, "bid", 100, 1);
		const response = await call(service, "GET", "/transactions");
		expect(response).toEqual({ status: 200, body: [] });
	});

	test("lists trades oldest first", async () => {
		const service = await makeService();
		await postOrder(service, "ask", 100, 2);
		await postOrder(service, "ask", 101, 2);
		await postOrder(service, "bid", 101, 3);
		const response = await call(service, "GET", "/transactions");
		expect(response).toEqual({
			status: 200,
			body: [
				{ bidId: 3, askId: 1, price: 100, quantity: 2, timestamp: TIME },
				{ bidId: 3, askId: 2, price: 101, quantity: 1, timestamp: TIME },
			],
		});
	});
});