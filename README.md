# Limit Order Book

A full-stack limit order book in TypeScript, with price-time priority matching, four order types and a web dashboard.

![Dashboard screenshot](Dashboard%20screenshot.png)

**[Watch the demo](https://youtu.be/WIQeR-Crsk4)**

## What it does

A limit order book keeps track of the buy orders (bids) and sell orders (asks) for an asset, and matches them when their prices cross. With this app you can:

- Place bids and asks, which match automatically, including partial fills
- Choose how long an order stays active
- Cancel open orders by ID
- See the top bids and asks, with total quantity and value per side
- Follow trade prices on a chart
- Restart the server without losing the book

## Order types

| Type | Behaviour |
|---|---|
| GTC (good 'til cancelled) | Rests on the book until filled or cancelled |
| GTD (good 'til date) | Rests until filled, cancelled or expired |
| IOC (immediate or cancel) | Fills what it can now and cancels the rest |
| FOK (fill or kill) | Fills completely right away, or not at all |

## How matching works

The best price goes first, and orders at the same price are filled oldest first. Trades happen at the price of the order already on the book.

Say there are two asks: 5 units at $10 and 5 units at $11. A bid for 8 units at $11 buys 5 at $10, then 3 at $11. The other 2 units stay on the ask side.

## Quick start

You'll need Node.js and pnpm.

```bash
pnpm install
pnpm start
```

Then open http://localhost:3000.

To run the tests:

```bash
pnpm test
```

## Under the hood

- **Matching engine:** an `Orderbook` class, separate from the server and UI
- **Backend:** a REST API with JSON file persistence
- **Frontend:** a TypeScript dashboard using Chart.js
- **Testing:** Vitest

See the [API reference](API.md) and [design notes](DesignNotes.md).

## Possible improvements

- Keep orders sorted as they arrive, instead of sorting on each operation
- Split `addOrder` into smaller functions

## Acknowledgements

Started as a CPSC 210 course project. The REST framework was provided by the course, and parts of the code were written with help from generative AI.