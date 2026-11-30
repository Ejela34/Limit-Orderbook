# Order book simulator
## Description

An order book lists all the bid (buy) and ask (sell) orders of a stock or finanacial objects, and the history of completed transactions. This application is for market makers, traders, investors. It allows market makers to create an order book, and traders and investors to put up ask and bid orders in order to buy and sell stocks. I also has features to get a general analytics of the orderbook such as the total volume of orders.

## User Interview

From interviewing a trader, I found out that a feature that would be valuable for them would be to find the top bid or ask orders in the book. This helps the traders see the depth of the market. If the top five orders are all a similar price and have a big volume, then a trader is confident that buying or selling won't move the price too much. But if in the top five, the first order has a vastly different price and a small volume, then clearing that order could collapse the price of the stock. As a result of this interview, I added the viewTopOrders feature that allows the user to see the top bid or ask orders in the book.

## User stories

### Story 1: Viewing top orders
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

### Story 3: Finding matching orders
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

* Given an orderBook with no ask orders, when I ask for the best ask, I get an error message. (Interpreted by frontend as an empty table)
* Given an orderBook with no bid orders, when I ask for the best bid, I get an error message. (Interpreted by frontend as an empty table)

### Story 5: Closing
#### Statement
> As a stock exchange, I would like to be able to save the orderbook overnight so that orders not matched at closing are still available tomorrow at opening.
#### Success Criteria
* All orders on the book are saved are saved.
#### Error Criteria
* Throws an error if the directory to create the file on doesn't exist

### Story 6: Opening
#### Statement
> As a stock exchange, I would like to be able to reopen the orderbook and load all the orders that were at the closing the previous day.
#### Success Criteria
* All orders from the previous open day are successfully loaded in the orderbook.
* Creates a blank book if there is no previous file.
#### Error Criteria
* Throws an error if the file of the previous open day is malformed.

### Story 7:
#### Statement
> As a trader, I would like to be able to choose the type of order I want to submit.
#### Success Criteria
* When posting an order, it is possible to choose between different types such as "good till date" or "good till cancel" or "fill or kill" ...
#### Error Criteria
* Error if type is no one of the listed types.
* Error if an expiry date is given for a TIF that does not need one
* Error if expiry date is not valid (ex. before current time)

### Story 8:
#### Statement
> As a trader, I would be able to have a graph of the completed transactions in a certain window of time.
#### Success Criteria
* A graph shows all the visible transaction and their price level in a certain amount of time.
#### Error Criteria
* Error if there are no transactions to show. (Interpreted by Frontend as an empty graph)

## Final Design

### Main classes and methods, and dependencies

#### Domain

The only class is the Orderbook class. It holds bids, asks, transactions, nextOrderId and an injected Clock function. Orderbook holds:
1. addOrder, which validates, expires, matches and rests the order, and returns and AddOrderResult
2. cancelOrder, viewTopOrders, viewTransactions and getSummary, which dont depend on other methods are are self explanatory.
3. expireOrders which removes expires ordered from the book, this is called by addOrder.
4. toJSON and fromData which convert to and from OrderbookData, which is the type used to persist the book.

Most of these method depends on small helpers outside of the class. These include: canMatch, byPriority, fill, removeFilled, availableLiquidity and isTif.

#### Persistence

There are generic readJsonFile and writeJsonFile functions in persistence.ts, these have no dependencies on the rest. orderbookpersistence.ts holds functions to validate the JSON such as parseORder, parseOrders, parseTransaction and so on.

#### Backend

AppService holds a name, the path of the directory, and an Orderbook object. This is built when loading a book from the disk. handlers.ts holds one handler per method of Orderbook, plus some helpers to validate user inputs. The routes of all these handlers are stored in routes.ts

#### Frontend

The Dashboard class holds the methods start, placeOrder, cancelOrder, and so on.

#### Dependecy graph (Made with the help of Gen AI)
```
start.ts ──► framework/server ──► framework/router
   │                                   ▲
   ├──► routes.ts ──► handlers.ts ─────┤ (types, respond/fail)
   │                     │   │
   └──► service.ts       │   └──► classes.ts (isTif)
            │            ▼
            └──► orderbookpersistence.ts ──► classes.ts (Orderbook)
                         │                        │
                         ▼                        ▼
                  persistence.ts            types.ts, result.ts
```
```
browser.ts ──► app.ts ──► dashboard.ts ──► client/api.ts ──► types.ts, result.ts
                              │
                              ├──► view/orderbook.ts ──► types.ts
                              ├──► dom.ts
                              └──► classes.ts (isTif only)
```

### Strengths of design

#### 1. It is easy to add new Time in Force instructions
To add a TIF instructions, you only need to add it to the TIF type, and add a branch in the add order function. So it is only extension, nothing needs to be modified.
#### 2. Good error handling.
All the error handling use the Result type. Because of this the errors are always handled and error messages are passed along.

### Weaknesses of design

#### 1. Bad time complexity
Every time addOrder, viewTopOrders, and getSummary is called, the array of orders is sorted. This is fine since I have only a few hundred orders on my book, but it will become a problem if much more orders are added. A potential fix could be to store the orders already sorted by price instead of in chronological order.

#### 2. addOrder has too much responsibility
The addOrder method does too much. It validates input, checks the TIF, does the matching, builds orders, expires orders and so on. Splitting it into smaller functions that each have only one role would be easier to test, maintain and modify if needed.

#### 3. isTif lives in classes.ts
isTif lives in classes.ts which causes many other things to depend on classes.ts when they only need isTif. It would be a better choice for isTif to live in types.ts with the TIF type.

## Demo video
https://youtu.be/WIQeR-Crsk4 

### Repository Mechanics

The mechanics of working with this repository can be found in [DEV.md](DEV.md).

For Phase 1 you will mainly edit this file and add new model files to your `src/` directory and test files in your `test/` directory.Most of the provided files will be used in Phase 2 and Phase 3 (specifically the Framework files, described in [FRAMEWORK.md](FRAMEWORK.md)). 

