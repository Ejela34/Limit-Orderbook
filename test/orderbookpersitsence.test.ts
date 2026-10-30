import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { Orderbook } from "../src/classes";
import {
	bookPath,
	FORMAT_VERSION,
	loadOrderbook,
	parseOrderbook,
	saveOrderbook,
} from "../src/server/orderbookpersistence";
import type { Result } from "../src/result";

/** Returns the value of a success, or fails the test with the error message. */
function unwrap<T>(result: Result<T, string>): T {
	if (!result.ok) {
		throw new Error("expected ok but got error: " + result.error);
	}
	return result.value;
}

type RawOrder = Record<string, unknown>;
type RawData = {
	version: unknown;
	name: unknown;
	nextOrderId: unknown;
	bids: RawOrder[];
	asks: RawOrder[];
	transactions: RawOrder[];
};

/**
 * A fresh, fully valid saved orderbook. Each test copies and breaks one thing.
 * Highest id used is 4, so nextOrderId 5 is the smallest valid value.
 */
function validData(): RawData {
	return {
		version: FORMAT_VERSION,
		name: "Test Book",
		nextOrderId: 5,
		bids: [{ id: 1, type: "bid", price: 100, quantity: 2, value: 200, timestamp: 1000 }],
		asks: [{ id: 2, type: "ask", price: 110, quantity: 3, value: 330, timestamp: 1000 }],
		transactions: [{ bidId: 3, askId: 4, price: 105, quantity: 1, timestamp: 1000 }],
	};
}

/** validData() with the first order on one side changed. */
function withOrder(side: "bids" | "asks", overrides: RawOrder): RawData {
	const data = validData();
	data[side][0] = { ...data[side][0], ...overrides };
	return data;
}

/** validData() with the first transaction changed. */
function withTransaction(overrides: RawOrder): RawData {
	const data = validData();
	data.transactions[0] = { ...data.transactions[0], ...overrides };
	return data;
}

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "orderbook-persist-"));
	tempDirs.push(dir);
	return dir;
}

afterEach(async () => {
	for (const dir of tempDirs.splice(0)) {
		await rm(dir, { recursive: true, force: true });
	}
});

describe("bookPath", () => {
	test("puts orderbook.json inside the persist directory", () => {
		expect(bookPath("data")).toBe(join("data", "orderbook.json"));
	});
	test("works with a nested directory", () => {
		expect(bookPath(join("a", "b"))).toBe(join("a", "b", "orderbook.json"));
	});
});

describe("parseOrderbook: valid data", () => {
	test("rebuilds a book that serializes back to the same data", () => {
		const data = validData();
		const book = unwrap(parseOrderbook(data));
		expect(book.toJSON()).toEqual(data);
	});

	test("an empty book is valid", () => {
		const data = { ...validData(), nextOrderId: 1, bids: [], asks: [], transactions: [] };
		const book = unwrap(parseOrderbook(data));
		expect(book.toJSON()).toEqual(data);
		expect(book.name).toBe("Test Book");
	});

	test("restores nextOrderId, so the next order gets that id", () => {
		const book = unwrap(parseOrderbook(validData()));
		const added = unwrap(book.addOrder("bid", 50, 1));
		expect(added.id).toBe(5);
	});

	test("uses the clock it is given", () => {
		const book = unwrap(parseOrderbook(validData(), () => 5000));
		unwrap(book.addOrder("bid", 50, 1));
		const top = unwrap(book.viewTopOrders("bid", 5));
		expect(top.find((o) => o.id === 5)?.timestamp).toBe(5000);
	});

	test("restored orders still take part in matching", () => {
		const book = unwrap(parseOrderbook(validData()));
		// The saved ask is id 2: 3 units at 110. A bid at 110 for 1 unit should trade against it.
		const added = unwrap(book.addOrder("bid", 110, 1));
		expect(added.transactions).toEqual([
			{ bidId: 5, askId: 2, price: 110, quantity: 1, timestamp: expect.any(Number) },
		]);
	});

	test("transaction ids may repeat open order ids (a partially filled order is in both)", () => {
		const data = withTransaction({ bidId: 1, askId: 2 });
		expect(parseOrderbook(data).ok).toBe(true);
	});

	test("does not share objects with its input", () => {
		const data = validData();
		const book = unwrap(parseOrderbook(data));
		unwrap(book.cancelOrder(1));
		expect(data.bids).toHaveLength(1);
		expect(data.bids[0].quantity).toBe(2);
	});
});

describe("parseOrderbook: top-level validation", () => {
	test.each([
		["null", null],
		["a string", "hello"],
		["a number", 42],
		["undefined", undefined],
	])("rejects %s", (_label, raw) => {
		expect(parseOrderbook(raw)).toEqual({ ok: false, error: "saved orderbook is not a JSON object" });
	});

	test("rejects an unsupported version", () => {
		expect(parseOrderbook({ ...validData(), version: 2 })).toEqual({
			ok: false,
			error: "unsupported orderbook file version: 2",
		});
	});
	test("rejects a missing version", () => {
		const { version: _version, ...withoutVersion } = validData();
		expect(parseOrderbook(withoutVersion)).toEqual({
			ok: false,
			error: "unsupported orderbook file version: undefined",
		});
	});

	test.each([
		["empty", ""],
		["a number", 5],
		["missing", undefined],
	])("rejects a name that is %s", (_label, name) => {
		expect(parseOrderbook({ ...validData(), name })).toEqual({
			ok: false,
			error: "orderbook name must be a non-empty string",
		});
	});

	test.each([
		["zero", 0],
		["negative", -1],
		["fractional", 1.5],
		["a string", "5"],
		["missing", undefined],
	])("rejects a nextOrderId that is %s", (_label, nextOrderId) => {
		expect(parseOrderbook({ ...validData(), nextOrderId })).toEqual({
			ok: false,
			error: "nextOrderId must be a whole number >= 1",
		});
	});

	test.each(["bids", "asks"])("rejects %s that is not an array", (side) => {
		expect(parseOrderbook({ ...validData(), [side]: "nope" })).toEqual({
			ok: false,
			error: side + " must be an array",
		});
	});

	test("rejects transactions that is not an array", () => {
		expect(parseOrderbook({ ...validData(), transactions: {} })).toEqual({
			ok: false,
			error: "transactions must be an array",
		});
	});
});

describe("parseOrderbook: order validation", () => {
	describe.each([
		["bids", "bid"],
		["asks", "ask"],
	] as const)("%s", (side, type) => {
		const label = side + "[0]";

		test("rejects an entry that is not an object", () => {
			const data = validData();
			data[side][0] = null as unknown as RawOrder;
			expect(parseOrderbook(data)).toEqual({ ok: false, error: label + " is not an object" });
		});

		test.each([
			["zero", 0],
			["negative", -3],
			["fractional", 1.5],
			["a string", "1"],
			["missing", undefined],
		])("rejects an id that is %s", (_what, id) => {
			expect(parseOrderbook(withOrder(side, { id }))).toEqual({ ok: false, error: label + " has an invalid id" });
		});

		test("rejects an order on the wrong side", () => {
			const wrong = type === "bid" ? "ask" : "bid";
			expect(parseOrderbook(withOrder(side, { type: wrong }))).toEqual({
				ok: false,
				error: label + " must have type '" + type + "'",
			});
		});

		test.each([
			["zero", 0],
			["negative", -1],
			["Infinity", Number.POSITIVE_INFINITY],
			["NaN", Number.NaN],
			["a string", "100"],
			["missing", undefined],
		])("rejects a price that is %s", (_what, price) => {
			expect(parseOrderbook(withOrder(side, { price }))).toEqual({
				ok: false,
				error: label + " has an invalid price",
			});
		});

		test.each([
			["zero", 0],
			["negative", -2],
			["fractional", 1.5],
			["a string", "2"],
			["missing", undefined],
		])("rejects a quantity that is %s", (_what, quantity) => {
			expect(parseOrderbook(withOrder(side, { quantity }))).toEqual({
				ok: false,
				error: label + " has an invalid quantity",
			});
		});

		test.each([
			["negative", -1],
			["fractional", 0.5],
			["a string", "1000"],
			["missing", undefined],
		])("rejects a timestamp that is %s", (_what, timestamp) => {
			expect(parseOrderbook(withOrder(side, { timestamp }))).toEqual({
				ok: false,
				error: label + " has an invalid timestamp",
			});
		});

		test("accepts a timestamp of 0", () => {
			expect(parseOrderbook(withOrder(side, { timestamp: 0 })).ok).toBe(true);
		});

		test("rejects a value that does not equal price * quantity", () => {
			expect(parseOrderbook(withOrder(side, { value: 1 }))).toEqual({
				ok: false,
				error: label + " value does not equal price * quantity",
			});
		});

		test("reports the index of the broken order", () => {
			const data = validData();
			data[side].push({ ...data[side][0], id: 9, price: -1 });
			expect(parseOrderbook(data)).toEqual({ ok: false, error: side + "[1] has an invalid price" });
		});
	});
});

describe("parseOrderbook: transaction validation", () => {
	test("rejects an entry that is not an object", () => {
		const data = validData();
		data.transactions[0] = "nope" as unknown as RawOrder;
		expect(parseOrderbook(data)).toEqual({ ok: false, error: "transactions[0] is not an object" });
	});

	test.each([
		["bidId zero", { bidId: 0 }],
		["askId zero", { askId: 0 }],
		["bidId fractional", { bidId: 1.5 }],
		["askId a string", { askId: "4" }],
		["bidId missing", { bidId: undefined }],
	])("rejects %s", (_what, overrides) => {
		expect(parseOrderbook(withTransaction(overrides))).toEqual({
			ok: false,
			error: "transactions[0] has an invalid bidId or askId",
		});
	});

	test.each([
		["zero", 0],
		["negative", -1],
		["Infinity", Number.POSITIVE_INFINITY],
		["a string", "105"],
	])("rejects a price that is %s", (_what, price) => {
		expect(parseOrderbook(withTransaction({ price }))).toEqual({
			ok: false,
			error: "transactions[0] has an invalid price",
		});
	});

	test.each([
		["zero", 0],
		["fractional", 1.5],
		["negative", -1],
	])("rejects a quantity that is %s", (_what, quantity) => {
		expect(parseOrderbook(withTransaction({ quantity }))).toEqual({
			ok: false,
			error: "transactions[0] has an invalid quantity",
		});
	});

	test.each([
		["negative", -1],
		["fractional", 0.5],
	])("rejects a timestamp that is %s", (_what, timestamp) => {
		expect(parseOrderbook(withTransaction({ timestamp }))).toEqual({
			ok: false,
			error: "transactions[0] has an invalid timestamp",
		});
	});

	test("reports the index of the broken transaction", () => {
		const data = validData();
		data.transactions.push({ ...data.transactions[0], quantity: 0 });
		expect(parseOrderbook(data)).toEqual({ ok: false, error: "transactions[1] has an invalid quantity" });
	});
});

describe("parseOrderbook: cross-field rules", () => {
	test("rejects a duplicate id across bids and asks", () => {
		expect(parseOrderbook(withOrder("asks", { id: 1 }))).toEqual({ ok: false, error: "duplicate order id 1" });
	});

	test("rejects a duplicate id within one side", () => {
		const data = validData();
		data.bids.push({ ...data.bids[0], price: 50, value: 100 });
		expect(parseOrderbook(data)).toEqual({ ok: false, error: "duplicate order id 1" });
	});

	test("rejects a nextOrderId equal to the highest id", () => {
		expect(parseOrderbook({ ...validData(), nextOrderId: 4 })).toEqual({
			ok: false,
			error: "nextOrderId must be greater than every order id in the file",
		});
	});

	test("rejects a nextOrderId below an open order's id", () => {
		const data = { ...withOrder("asks", { id: 50 }), nextOrderId: 10 };
		expect(parseOrderbook(data)).toEqual({
			ok: false,
			error: "nextOrderId must be greater than every order id in the file",
		});
	});

	test("rejects a nextOrderId below a transaction's id", () => {
		const data = { ...withTransaction({ bidId: 40 }), nextOrderId: 10 };
		expect(parseOrderbook(data)).toEqual({
			ok: false,
			error: "nextOrderId must be greater than every order id in the file",
		});
	});

	test("accepts a nextOrderId just above the highest id", () => {
		expect(parseOrderbook({ ...validData(), nextOrderId: 5 }).ok).toBe(true);
	});

	test("accepts a nextOrderId far above the highest id", () => {
		expect(parseOrderbook({ ...validData(), nextOrderId: 1000 }).ok).toBe(true);
	});
});

describe("serialization round trip", () => {
	/** A book with open orders on both sides, a partial fill, and several trades. */
	function busyBook(): Orderbook {
		const book = new Orderbook("Busy", () => 1234);
		book.addOrder("ask", 100, 5);
		book.addOrder("ask", 101, 5);
		book.addOrder("bid", 90, 4);
		book.addOrder("bid", 101, 7); // trades 5 @100, then 2 @101
		return book;
	}

	test("toJSON -> JSON text -> parseOrderbook reproduces the book exactly", () => {
		const original = busyBook();
		const restored = unwrap(parseOrderbook(JSON.parse(JSON.stringify(original))));
		expect(restored.toJSON()).toEqual(original.toJSON());
	});

	test("the restored book behaves the same as the original from then on", () => {
		const original = busyBook();
		const restored = unwrap(parseOrderbook(JSON.parse(JSON.stringify(original)), () => 1234));
		expect(restored.addOrder("ask", 95, 6)).toEqual(original.addOrder("ask", 95, 6));
		expect(restored.toJSON()).toEqual(original.toJSON());
	});

	test("decimal prices survive the round trip (value === price * quantity still holds)", () => {
		const book = new Orderbook("Decimals", () => 1);
		book.addOrder("bid", 0.1, 3);
		book.addOrder("ask", 19.99, 7);
		const restored = parseOrderbook(JSON.parse(JSON.stringify(book)));
		expect(restored.ok).toBe(true);
	});
});

describe("loadOrderbook", () => {
	test("a missing file gives a fresh empty book with the given name", async () => {
		const dir = await makeTempDir();
		const book = unwrap(await loadOrderbook(bookPath(dir), "Fresh"));
		expect(book.toJSON()).toEqual({
			version: FORMAT_VERSION,
			name: "Fresh",
			nextOrderId: 1,
			bids: [],
			asks: [],
			transactions: [],
		});
	});

	test("a missing file is not created by loading", async () => {
		const dir = await makeTempDir();
		await loadOrderbook(bookPath(dir), "Fresh");
		await expect(readFile(bookPath(dir), "utf8")).rejects.toThrow();
	});

	test("the fresh book uses the clock it is given", async () => {
		const dir = await makeTempDir();
		const book = unwrap(await loadOrderbook(bookPath(dir), "Fresh", () => 777));
		unwrap(book.addOrder("bid", 10, 1));
		expect(unwrap(book.viewTopOrders("bid", 1))[0].timestamp).toBe(777);
	});

	test("loads a saved file", async () => {
		const dir = await makeTempDir();
		const data = validData();
		await writeFile(bookPath(dir), JSON.stringify(data), "utf8");
		const book = unwrap(await loadOrderbook(bookPath(dir), "ignored"));
		expect(book.toJSON()).toEqual(data);
	});

	test("the name in the file wins over the fallback name", async () => {
		const dir = await makeTempDir();
		await writeFile(bookPath(dir), JSON.stringify(validData()), "utf8");
		const book = unwrap(await loadOrderbook(bookPath(dir), "ignored"));
		expect(book.name).toBe("Test Book");
	});

	test("loaded book uses the clock it is given", async () => {
		const dir = await makeTempDir();
		await writeFile(bookPath(dir), JSON.stringify(validData()), "utf8");
		const book = unwrap(await loadOrderbook(bookPath(dir), "ignored", () => 9999));
		unwrap(book.addOrder("bid", 10, 1));
		const top = unwrap(book.viewTopOrders("bid", 5));
		expect(top.find((o) => o.id === 5)?.timestamp).toBe(9999);
	});

	test("a file that is not valid JSON is an error naming the file", async () => {
		const dir = await makeTempDir();
		const path = bookPath(dir);
		await writeFile(path, "{ this is not json", "utf8");
		expect(await loadOrderbook(path, "x")).toEqual({ ok: false, error: path + " is not valid JSON" });
	});

	test("an empty file is an error, not a fresh book", async () => {
		const dir = await makeTempDir();
		const path = bookPath(dir);
		await writeFile(path, "", "utf8");
		const result = await loadOrderbook(path, "x");
		expect(result.ok).toBe(false);
	});

	test("a file containing JSON null is an error, not a fresh book", async () => {
		const dir = await makeTempDir();
		const path = bookPath(dir);
		await writeFile(path, "null", "utf8");
		expect(await loadOrderbook(path, "x")).toEqual({
			ok: false,
			error: path + ": saved orderbook is not a JSON object",
		});
	});

	test("valid JSON with invalid content is an error prefixed with the path", async () => {
		const dir = await makeTempDir();
		const path = bookPath(dir);
		await writeFile(path, JSON.stringify(withOrder("bids", { price: -1 })), "utf8");
		expect(await loadOrderbook(path, "x")).toEqual({ ok: false, error: path + ": bids[0] has an invalid price" });
	});

	test("an unreadable path (a directory) is an error, not a fresh book", async () => {
		const dir = await makeTempDir();
		const result = await loadOrderbook(dir, "x");
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain("could not read");
		}
	});
});

describe("saveOrderbook", () => {
	test("writes the book's state as JSON", async () => {
		const dir = await makeTempDir();
		const book = new Orderbook("Saved", () => 1000);
		book.addOrder("bid", 100, 2);
		expect(await saveOrderbook(bookPath(dir), book)).toEqual({ ok: true, value: undefined });
		const text = await readFile(bookPath(dir), "utf8");
		expect(JSON.parse(text)).toEqual(book.toJSON());
	});

	test("creates missing directories", async () => {
		const dir = await makeTempDir();
		const path = join(dir, "a", "b", "orderbook.json");
		const result = await saveOrderbook(path, new Orderbook("Nested"));
		expect(result.ok).toBe(true);
		expect(JSON.parse(await readFile(path, "utf8")).name).toBe("Nested");
	});

	test("overwrites an existing file", async () => {
		const dir = await makeTempDir();
		const path = bookPath(dir);
		await saveOrderbook(path, new Orderbook("First"));
		await saveOrderbook(path, new Orderbook("Second"));
		expect(JSON.parse(await readFile(path, "utf8")).name).toBe("Second");
	});

	test("does not change the book it saves", async () => {
		const dir = await makeTempDir();
		const book = new Orderbook("Unchanged", () => 1000);
		book.addOrder("bid", 100, 2);
		const before = book.toJSON();
		await saveOrderbook(bookPath(dir), book);
		expect(book.toJSON()).toEqual(before);
	});

	test("fails with an error when the file cannot be written", async () => {
		const dir = await makeTempDir();
		const blocker = join(dir, "not-a-directory");
		await writeFile(blocker, "x");
		const result = await saveOrderbook(join(blocker, "orderbook.json"), new Orderbook("Nope"));
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain("could not write");
		}
	});

	test("save then load gives back an identical book, and ids continue", async () => {
		const dir = await makeTempDir();
		const book = new Orderbook("Round Trip", () => 1000);
		book.addOrder("ask", 100, 5);
		book.addOrder("bid", 100, 3);
		book.addOrder("bid", 90, 1);
		await saveOrderbook(bookPath(dir), book);

		const loaded = unwrap(await loadOrderbook(bookPath(dir), "ignored", () => 1000));
		expect(loaded.toJSON()).toEqual(book.toJSON());
		expect(unwrap(loaded.addOrder("bid", 50, 1)).id).toBe(unwrap(book.addOrder("bid", 50, 1)).id);
	});

	test("save into a directory made with mkdir ahead of time also works", async () => {
		const dir = await makeTempDir();
		await mkdir(join(dir, "ready"));
		const result = await saveOrderbook(join(dir, "ready", "orderbook.json"), new Orderbook("Ready"));
		expect(result.ok).toBe(true);
	});
});