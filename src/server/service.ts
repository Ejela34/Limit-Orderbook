import { mkdir } from "node:fs/promises";
import { Orderbook } from "../classes";
import type { Clock } from "../types";
import { bookPath, loadOrderbook } from "./orderbookpersistence";

/**
 * The state your handlers work on. Every handler receives this state.
 *
 * Currently, just a name. In Phase 2, you can make it contain any model
 * elements you need to share across your system.
 *
 * persistDir is the path of the saved files
 */
export type AppService = {
	name: string;
	persistDir: string;
	book: Orderbook;
};

/**
 * Builds the service the server runs with. `start.ts` calls it
 * when the server is started. In Phase 2, load saved state from
 * disk here. Tests build their own AppService to control their state.
 *
 * @returns the service handlers will be given
 */
export async function startService(persistDir: string, now: Clock = Date.now): Promise<AppService> {
	await mkdir(persistDir, { recursive: true });
	const loaded = await loadOrderbook(bookPath(persistDir), "main", now);
	if (!loaded.ok) {
		throw new Error(loaded.error);
	}
	//await Promise.resolve(); // in Phase 2, load saved state here
	return { name: "Orderbook Service", persistDir: persistDir, book: loaded.value };
}
