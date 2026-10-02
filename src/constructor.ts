import { Result } from "./result"
import { Orderbook, orderType, order, transaction, summary} from "./types"


/**
 * Makes a new empty orderbook
 * 
 * @param name the name of the orderbook
 * @return Orderbook 
 */
export function makeOrderbook(name: string): Orderbook {
    return {name: name, bids: [], asks: [], transactions: []}
}


/**
 * Create a new order
 * 
 * Enforces the following invariants:
 * price > 0
 * quantity > 0 and a full number
 * timestamp >= 0 and a full number
 * 
 */
export function addOrder(orderbook: Orderbook, type: orderType, price: number, quantity: number, timestamp: number): Result<void, string> {
    if (price <= 0) {
        return {ok: false, error: "Price must be greater than 0"}
    } if (quantity <= 0 || !Number.isInteger(quantity)) {
        return {ok: false, error: "Quantity must be a positive integer"}
    } if (timestamp < 0 || !Number.isInteger(timestamp)) {
        return {ok: false, error: "Timestamp must be a non-negative integer"}
    } if (type !== "bid" && type !== "ask") {
        return {ok: false, error: "Type must be 'bid' or 'ask'"}
    }
    const order: order = {type: type, price: price, quantity: quantity, timestamp: timestamp}
    if (type === "bid") {
        orderbook.bids.push(order)
        return {ok: true, value: undefined}
    } if (type === "ask") {
        orderbook.asks.push(order)
        return {ok: true, value: undefined}
    } else {
        return {ok: false, error: "Type must be 'bid' or 'ask'"}
    }
}

/**
 * Creates a summary of the orderbook, including best bid and ask, total quantities and prices.
 */
export function getSummary(orderbook: Orderbook): summary {

    // Finding best bid

    if (orderbook.bids.length === 0) {
        const bestBid = null
    }
    const bestBid = orderbook.bids.reduce((best, current) => {
        if (current.price > best.price) {
            return current
        } else if (current.price === best.price && current.timestamp < best.timestamp) {
            return current
        } else {
            return best
        }
    }, orderbook.bids[0])

    // Finding best ask

    if (orderbook.asks.length === 0) {
        const bestAsk = null
    }
    const bestAsk = orderbook.asks.reduce((best, current) => {
        if (current.price < best.price) {
            return current
        } else if (current.price === best.price && current.timestamp < best.timestamp) {
            return current
        } else {
            return best
        }
    }, orderbook.asks[0])

    // Finding bids quantity
    const bidsQuantity = orderbook.bids.reduce((total, current) => total + current.quantity, 0)

    // Finding asks quantity
    const asksQuantity = orderbook.asks.reduce((total, current) => total + current.quantity, 0)

    // Finding bids total price
    const bidsTotalPrice = orderbook.bids.reduce((total, current) => total + current.price, 0)

    // Finding asks total price
    const asksTotalPrice = orderbook.asks.reduce((total, current) => total + current.price, 0)

    // Returning summary
    return {bestBid: bestBid, bestAsk: bestAsk, bidsQuantity: bidsQuantity, asksQuantity: asksQuantity, bidsTotalPrice: bidsTotalPrice, asksTotalPrice: asksTotalPrice}
}
