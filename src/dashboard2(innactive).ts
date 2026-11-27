import Chart from "chart.js/auto";
import { getReadings, getStation, getStations, type StationSummary } from "./client/api";
import { requireElement } from "./dom";
import { chartTitle, highsAndLows, stationOptions, stepDay, type TideTurn, tideCurve, turnLabel } from "./view/tides";


export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

/**
 * The tide dashboard: the page's controls, its chart, and the service it
 * talks to, bundled with the operations that keep the page up to date.
 *
 * INVARIANT: every element the page contract in README.md names exists, and
 * the chart draws on the page's canvas. The constructor establishes this, and
 * those fields are private and readonly, so nothing outside can undo it. Two
 * fields do change: the day shown, always from 1 to LAST_DAY, and
 * stopPlaying, which is set only while the month is playing.
 */
export class Dashboard {
    private readonly side: HTMLSelectElement; //Side select element, either bid or ask
    private readonly price: HTMLInputElement; //The price
    private readonly tif: HTMLSelectElement; //The tif instruction
    private readonly expiry: HTMLInputElement; //The expiry
    private readonly quantity: HTMLInputElement;
    private readonly orderId: HTMLInputElement;
	private readonly chart: Chart<"line", number[], number>;
	private readonly fetchLike: FetchLike;

	/**
	 * Finds every element of the page contract and creates an empty chart.
	 * Nothing is requested until start is called.
	 *
	 * @param {Document} document the page, which must contain the elements README.md names
	 * @param {FetchLike} fetchLike the function to send requests with: the browser's fetch,
	 *   or a fake in tests
	 * @throws {Error} "the page has no element matching <selector>" when the
	 *   page is missing one of them
	 */
	public constructor(document: Document, fetchLike: FetchLike) {
		this.chart = new Chart(
			requireElement<HTMLCanvasElement>(document, "#tides"),
			tideCurve([], 0, EMPTY_CHART_MAX, ""),
		);
		this.fetchLike = fetchLike;
        this.side = requireElement<HTMLSelectElement>(document, "#side")
        this.price = requireElement<HTMLInputElement>(document, "#price")
        this.tif = requireElement<HTMLSelectElement>(document, "#tif")
        this.expiry = requireElement<HTMLInputElement>(document, "#expiry")
        this.quantity = requireElement<HTMLInputElement>(document, "#quantity")
        this.orderId = requireElement<HTMLInputElement>(document, "#order-id")
	}

	/**
	 * Fills the station picker from the service, connects the controls, and
	 * shows the first station's day. A service error goes in the message.
	 *
	 * @returns {Promise<void>} settles once the picker is filled and the first day is shown
	 */
	public async start(): Promise<void> {
		const stations = await getStations(this.fetchLike);
		if (stations.ok === false) {
			this.message.textContent = stations.error;
			return;
		}
		fillPicker(this.station, stations.value);
		this.station.addEventListener("change", async (): Promise<void> => {
			await this.showDay();
		});
		this.previousButton.addEventListener("click", async (): Promise<void> => {
			await this.moveDay(-1);
		});
		this.nextButton.addEventListener("click", async (): Promise<void> => {
			await this.moveDay(1);
		});
		this.playButton.addEventListener("click", (): void => {
			this.togglePlay();
		});
		if (stations.value.length > 0) {
			await this.showDay();
		}
	}

	/**
	 * Shows the chosen station's current day: redraws the chart, titled with the station, day,
	 * and moon phase and with the height axis fixed at the station's maximum height, and lists the
	 * day's highs and lows. A service error goes in the message and leaves the chart and the list
	 * as they were.
	 *
	 * @returns {Promise<void>} settles once the day is shown or the error reported
	 */
	public async showDay(): Promise<void> {
		const station = await getStation(this.fetchLike, this.station.value);
		if (station.ok === false) {
			this.message.textContent = station.error;
			return;
		}
		const readings = await getReadings(this.fetchLike, this.station.value, this.day);
		if (readings.ok === false) {
			this.message.textContent = readings.error;
			return;
		}
		this.message.textContent = "";
		const title = chartTitle(station.value.title, this.day, readings.value);
		const curve = tideCurve(readings.value, station.value.meanLevel, station.value.maxHeight, title);
		this.chart.data = curve.data;
		this.chart.options = curve.options ?? {};
		this.chart.update();
		showTurns(this.turnList, highsAndLows(readings.value));
	}

	/**
	 * Moves the day `step` days, wrapping around the month, and shows it.
	 *
	 * @param {number} step 1 for the next day, -1 for the previous
	 * @returns {Promise<void>} settles once the new day is shown
	 */
	private async moveDay(step: number): Promise<void> {
		this.day = stepDay(this.day, step);
		await this.showDay();
	}

}

/**
 * Replaces the picker's options with one per station, in stationOptions' order.
 *
 * @param {HTMLSelectElement} picker the station picker
 * @param {StationSummary[]} stations the stations
 * @returns {void}
 */
export function fillPicker(picker: HTMLSelectElement, stations: StationSummary[]): void {
	picker.replaceChildren();
	for (const option of stationOptions(stations)) {
		const element = picker.ownerDocument.createElement("option");
		element.value = option.value;
		element.textContent = option.label;
		picker.appendChild(element);
	}
}

