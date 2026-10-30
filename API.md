# App Service API

## `POST /postorder`

Adds an order to the book.

| | |
|---|---|
| Method | `POST` |
| Path | `/postorder` |
| Parameters | `type` (query): bid or ask. `price` (query): a whole number > 0. `quantity`(query): a number > 0 |
| Success | `200` with `void`.  |
| Failures | `400` with error message if parameters are malformed |

## `GET /toporders`

Get the top orders of the book

| | |
|---|---|
| Method | `GET` |
| Path | `/summary` |
| Parameters | `side` (query): bid or ask. `count` (query): a whole number > 0 |
| Success | `200` with a `Order[]` object.  |
| Failures | `404` with error message if book not found, `400` if the book can't produce a summary|


## `GET /summary`

Get a summary of the book

| | |
|---|---|
| Method | `GET` |
| Path | `/summary` |
| Parameters | none |
| Success | `200` with a `Summary` object.  |
| Failures | `404` with error message if book not found, `400` if the book can't produce a summary|