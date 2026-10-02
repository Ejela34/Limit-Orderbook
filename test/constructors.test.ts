import { Orderbook, order, transaction, summary } from "../src/types"
import { makeOrderbook, addOrder, getSummary } from "../src/constructor"
import { describe, expect, test } from "vitest";

// tests for makeOrderbook

describe("makeOrderbook", () => {
    test("creates an empty orderbook with the given name", () => {
    const result = makeOrderbook("Test Orderbook");

    expect(result).toEqual({
      name: "Test Orderbook",
      bids: [],
      asks: [],
      transactions: [],
    });
  });
})