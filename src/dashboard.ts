import Chart from "chart.js/auto";
import { cancelOrder, type FetchLike, getTopOrders, getTransactions, postOrder } from "./client/api";
import { requireElement } from "./dom";
import { isTif } from "./classes";
import type { TIF } from "./types";
import { describeResult, expiryToMs, type OrderRow, orderRows, tradePoints } from "./view/orderbook";

export type { FetchLike };

/** How many bids and asks the tables show. */
const TABLE_DEPTH = 20;

/**
 * The order book dashboard: the page's controls, its tables, its chart, and
 * the service it talks to, bundled with the operations that keep the page up
 * to date.
 *
 * INVARIANT: every element the page contract names exists, and the chart draws
 * on the page's canvas. The constructor establishes this, and the fields are
 * private and readonly, so nothing outside can undo it.
 *
 * Page contract (ids / selectors):
 *   #side, #price, #quantity, #tif, #expiry, #order-id  the order form
 *   #place-order, #cancel-order                          the buttons
 *   #message                                             status / error line
 *   #bids-table tbody, #asks-table tbody                 the tables
 *   #chart (a <canvas>)                                  the trades chart
 */
export class Dashboard {
	private readonly side: HTMLSelectElement;
	private readonly price: HTMLInputElement;
	private readonly quantity: HTMLInputElement;
	private readonly tif: HTMLSelectElement;
	private readonly expiry: HTMLInputElement;
	private readonly orderId: HTMLInputElement;
	private readonly placeButton: HTMLButtonElement;
	private readonly cancelButton: HTMLButtonElement;
	private readonly message: HTMLElement;
	private readonly bidsBody: HTMLTableSectionElement;
	private readonly asksBody: HTMLTableSectionElement;
	private readonly chart: Chart<"line", number[], string>;
	private readonly fetchLike: FetchLike;

	/**
	 * Finds every element of the page contract and creates an empty chart.
	 * Nothing is requested until start is called.
	 *
	 * @param {Document} document the page
	 * @param {FetchLike} fetchLike the function to send requests with
	 * @throws {Error} "the page has no element matching <selector>" when the
	 *   page is missing one of them
	 */
	public constructor(document: Document, fetchLike: FetchLike) {
		this.fetchLike = fetchLike;
		this.side = requireElement<HTMLSelectElement>(document, "#side");
		this.price = requireElement<HTMLInputElement>(document, "#price");
		this.quantity = requireElement<HTMLInputElement>(document, "#quantity");
		this.tif = requireElement<HTMLSelectElement>(document, "#tif");
		this.expiry = requireElement<HTMLInputElement>(document, "#expiry");
		this.orderId = requireElement<HTMLInputElement>(document, "#order-id");
		this.placeButton = requireElement<HTMLButtonElement>(document, "#place-order");
		this.cancelButton = requireElement<HTMLButtonElement>(document, "#cancel-order");
		this.message = requireElement<HTMLElement>(document, "#message");
		this.bidsBody = requireElement<HTMLTableSectionElement>(document, "#bids-table tbody");
		this.asksBody = requireElement<HTMLTableSectionElement>(document, "#asks-table tbody");
		this.chart = new Chart(requireElement<HTMLCanvasElement>(document, "#chart"), {
			type: "line",
			data: { labels: [], datasets: [{ label: "Trade price", data: [], borderColor: "#4ade80" }] },
			options: { responsive: true, maintainAspectRatio: false },
		});
	}

	/**
	 * Connects the buttons and shows the book as it stands now. A service
	 * error goes in the message.
	 *
	 * @returns {Promise<void>} settles once the first refresh is done
	 */
	public async start(): Promise<void> {
		this.placeButton.addEventListener("click", async (): Promise<void> => {
			await this.placeOrder();
		});
		this.cancelButton.addEventListener("click", async (): Promise<void> => {
			await this.cancelOrder();
		});
		await this.refresh();
	}

	/**
	 * Reads the form, sends the order, reports what happened, and refreshes.
	 * The server does the validating; its error goes in the message.
	 *
	 * @returns {Promise<void>} settles once the result is shown
	 */
	public async placeOrder(): Promise<void> {
		const side = this.side.value;
		if (side !== "bid" && side !== "ask") {
			this.message.textContent = "side must be 'bid' or 'ask'";
			return;
		}
		if (!isTif(this.tif.value)) {
			this.message.textContent = "unknown time in force " + this.tif.value;
			return;
		}
		const tif: TIF = this.tif.value;
		const expiresAt = tif === "GTD" ? expiryToMs(this.expiry.value) : undefined;

		const result = await postOrder(this.fetchLike, {
			type: side,
			price: Number(this.price.value),
			quantity: Number(this.quantity.value),
			timeInForce: tif,
			...(expiresAt !== undefined ? { expiresAt: expiresAt } : {}),
		});
		if (result.ok === false) {
			this.message.textContent = result.error;
			return;
		}
		await this.refresh();
		this.message.textContent = describeResult(result.value);
	}

	/**
	 * Cancels the order whose id is in the form, then refreshes.
	 *
	 * @returns {Promise<void>} settles once the result is shown
	 */
	public async cancelOrder(): Promise<void> {
		const id = this.orderId.value.trim();
		if (id === "") {
			this.message.textContent = "Enter the id of the order to cancel";
			return;
		}
		const result = await cancelOrder(this.fetchLike, id);
		if (result.ok === false) {
			this.message.textContent = result.error;
			return;
		}
		await this.refresh();
		this.message.textContent = "Cancelled order " + result.value.id;
	}

	/**
	 * Reloads the bids, asks, and trades from the service and redraws the
	 * tables and chart. A service error goes in the message and leaves the
	 * page as it was.
	 *
	 * @returns {Promise<void>} settles once the page is updated or the error reported
	 */
	public async refresh(): Promise<void> {
		const [bids, asks, trades] = await Promise.all([
			getTopOrders(this.fetchLike, "bid", TABLE_DEPTH),
			getTopOrders(this.fetchLike, "ask", TABLE_DEPTH),
			getTransactions(this.fetchLike),
		]);
		if (bids.ok === false) {
			this.message.textContent = bids.error;
			return;
		}
		if (asks.ok === false) {
			this.message.textContent = asks.error;
			return;
		}
		if (trades.ok === false) {
			this.message.textContent = trades.error;
			return;
		}
		this.message.textContent = "";
		fillTable(this.bidsBody, orderRows(bids.value));
		fillTable(this.asksBody, orderRows(asks.value));
		const points = tradePoints(trades.value);
		this.chart.data.labels = points.labels;
		this.chart.data.datasets[0].data = points.prices;
		this.chart.update();
	}
}

/**
 * Replaces a table body's rows with one row per entry: price, then quantity.
 *
 * @param {HTMLTableSectionElement} body the tbody to fill
 * @param {OrderRow[]} rows the rows to show
 * @returns {void}
 */
export function fillTable(body: HTMLTableSectionElement, rows: OrderRow[]): void {
	body.replaceChildren();
	for (const row of rows) {
		const tr = body.ownerDocument.createElement("tr");
		for (const text of [row.price, row.quantity]) {
			const td = body.ownerDocument.createElement("td");
			td.textContent = text;
			tr.appendChild(td);
		}
		body.appendChild(tr);
	}
}