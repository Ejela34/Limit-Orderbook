# App Service API

## `POST /postorder`

Adds an order to the book.

| | |
|---|---|
| Method | `POST` |
| Path | `/postorder` |
| Parameters | `type` (query): bid or ask. `price` (query): a whole number > 0. `quantity`(query): a number > 0. Optional paremeters: `timeInForce`(query):a TIF instruction. `expiresAt`(query): the expiry date of the order  |
| Success | `200` with `void`.  |
| Failures | `400` with error message if parameters are malformed |

## `GET /toporders`

Get the top orders of the book

| | |
|---|---|
| Method | `GET` |
| Path | `/toporders` |
| Parameters | `side` (query): bid or ask. `count` (query): a whole number > 0 |
| Success | `200` with a `Order[]` object.  |
| Failures | `404` with error message if book not found, `400` if viewTopOrders fails|

## `GET /summary`

Get the summary of the book

| | |
|---|---|
| Method | `GET` |
| Path | `/summary` |
| Parameters | none |
| Success | `200` with a `Summary` object.  |
| Failures | `404` with error message if book not found, `400` if the book can't produce a summary|


## `DELETE /orders/:id`

Removes an order from the book

| | |
|---|---|
| Method | `DELETE` |
| Path | `/orders` |
| Parameters | `id` (param): an order id |
| Success | `200` with the cancelled `Order`.  |
| Failures | `400` if id is invalid, `404` with error message if cancelling doesnt work, `500` if the book can't save|

## `GET /transactions`

Get a summary of the book

| | |
|---|---|
| Method | `GET` |
| Path | `/transactions` |
| Parameters | none |
| Success | `200` with a `Transaction[]` object.  |
| Failures | none |