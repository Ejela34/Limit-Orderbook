# Order book simulator
## Description

An order book lists all the buy and sell orders of a stock or finanacial objects, and the history of completed transactions. 

Each order book has:
- A name
- A function to add Buy orders which countain the bid price, the quantity, the time...
- A function to add Sell orders which contain the ask price, the quantity, the time...
- A function to get A history of completed transaction which is a pair of buy and sell orders.
- A function to get the highest bid, if tied, earlier time stamp win.
- A function to get the lowest ask, if tied, earlier time stamp win.
- An overview function that gives the highest bid, lowest ask, volume of bid and ask (in quantity and in total value)

Needs fix: The timestamp system is completly based on trust, we trust the user to input the real time. This should be changed to a system where the timestamp is automatic, or the timestamp could be unrelated to time and just be the number your order is (ie. 3 for third order of the day).

An idea for now, but I could have a function that "closes" the order book and automatically completes the best transaction possible to maximize profit.

An other idea: based on all the orders available, a optimal price should be calculated. 

## User Interview


## User stories

### Story 1: Viewing available orders
#### Statement

> As a trader, I would like to view the top N orders on either side of the book so that I can see who I'm trading against whitout going through the whole book.

#### Success Criteria:

* Given an orderbook and a count smaller than the amount of orders in the book, I will recieve the list of the top N orders in the book.
* Given an orderbook and a count greater than the amount of orders in the book, I will recieve the list of all orders in the book.
* Given an orderbook and a count of 1, I will get the best order in the book.

#### Error Criteria:

* If I input an count  <= 0 or that is not an integer, I will get an error message.

### Story 2: Adding orders to the book
#### Statement:

> As the owner of a stock, I would like to be able to put an ask order on the orderbook, in order to sell my stock.

#### Success Criteria:

* Given inputs that follow the invariant, no errors will be reported, and my order will be added to the orderbook.

#### Error Criteria:

* If my price is not a positive number, when I try to add my order, I will get an error message.
* If my quantity is not a positive full number, when I try to add my order, I will get an error message.
* If my timestamp is not a positive full number, when I try to add my order, I will get an error message.

### Story 3: Finding the best deal possible
#### Statement

> As an investor, I would like to find if there is an ask offer matching my price, so that I can buy a stock.

#### Success Criteria:
* Given an ask order where the price is below or at my price, when I ask if the order matches, I should get true.
* Given an ask order where the price is above my price, when I ask if the order matches, I should get false.
#### Error Criteria:
* Given a price that's not greater than 0, when I ask if the order matchs, I should get an error message.

### Story 4: Seeing the state of the market
#### Statement:

> As a trader, I would like to see the overall state of the market, so that I can try to predict its movement

#### Success Criteria:

* Given an orderBook, I can see the lowest ask
* Given an orderBook, I can see the highest bid
* Given an orderBook, I can see the amount of ask orders, in quantity and dollar amount
* Given an orderBook, I can see the amount of bid orders, in quantity and dollar amount

#### Error Criteria:

* Given an orderBook with no ask orders, when I ask for the best ask, I get an error message.
* Given an orderBook with no bid orders, when I ask for the best bid, I get an error message.

### Project Specification

The project specifications can be found in [ELMS](https://elms.ltic.ubc.ca/#/2026w1/cpsc-210/project).

### Repository Mechanics

The mechanics of working with this repository can be found in [DEV.md](DEV.md).

For Phase 1 you will mainly edit this file and add new model files to your `src/` directory and test files in your `test/` directory.Most of the provided files will be used in Phase 2 and Phase 3 (specifically the Framework files, described in [FRAMEWORK.md](FRAMEWORK.md)). 

