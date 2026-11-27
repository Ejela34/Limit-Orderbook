import { wire } from "./app";

/**
 * NOTE: You will not need to modify this file.
 *
 * The browser entry point: the one place the real page meets the real
 * `fetch`. `pnpm tsx src/start.ts` bundles this file and everything it imports
 * into public/app.js, which public/index.html loads. Tests never run this;
 * they call `wire` themselves with a fake fetch.
 */
wire(document, (url: string, init?: RequestInit): Promise<Response> => fetch(url, init)).catch(
	(error: unknown): void => {
		document.body.textContent = "The dashboard could not start: " + String(error);
	},
);
