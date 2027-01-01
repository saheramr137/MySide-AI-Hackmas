# Box

**Built, and proved with the real Box on 2026-12-28,** in a [trial on the Sprite](box-setup.md#2-prove-it) with a copy of the records: [results](progress.md#box). **It runs in the private app** since `e00c55a`,
where a real owner and a real operator checked it, and no order has been imported. To show it, use the [demonstration on made-up records](box-demo.md). It follows the approved [rules for importing orders](../contracts.md#importing-orders).

**What it does for a person:** an owner picks a file with orders from a folder in Box, sees what would change, and confirms. Every kept view is tested against the new orders, and whoever has a view
that would now hide urgent work is warned, as in the demonstration. The owner can also see a report of all orders, download it, and send it to Box.

**Who can use it:** only an owner whom WorkOS has signed in. This person has the permission `orders.exchange`, which the server gives and checks again on every request. Demo accounts, team operators and visitors
do not have it, and the app that serves visitors has none of these endpoints.

## Connecting the account

Connected on 2026-12-28 with an account only for MySide, and only for the Sprite `myside-api`.

| Property | Value                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Sign-in  | OAuth. The project owner approves it in Box, and Fly.io keeps the token. The app never sees it                                       |
| Scope    | `root_readwrite`: **every file that the connected Box account can open,** to read and to write. No smaller one is offered by default |
| Address  | Through the gateway: `/2.0` for `api.box.com`, and `/upload` for sending files                                                       |

**So the account decides what is at risk:** one only for MySide, with two folders and made-up files. **[The steps](box-setup.md)** say how the project owner connects it, how the API area proves it on the Sprite without touching the
running app or its data, and how it is switched on.

| Question                                        | Seen on 2026-12-28                                                                  | What the code does                                                                                                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does a **download** arrive through the gateway? | Yes. The gateway follows Box's [redirect][download] itself and answers 200          | It would also follow a redirect that is passed on: once, only over HTTPS, only to `boxcloud.com`, and without a credential                                  |
| Can it **upload**?                              | Yes, at `<gateway_base_url>/upload/files/content`, up to 50 MiB according to Fly.io | `BOX_UPLOAD_CONNECTOR_URL` is `<gateway_base_url>/upload`, without `/2.0`. Without it, reports can only be downloaded, and the page says so ([Box][upload]) |
| Does the path begin with `/2.0`?                | Yes, for everything but the upload                                                  | Both addresses are settings, so no code depends on it                                                                                                       |

## The file

UTF-8 text with commas, semicolons or tabs, and one line of column names. Columns can be in any order. "Order ID" is the same as `order_id`.

```csv
order_id,customer,quantity,pickup_time
1042,Mona,4,18:00
1043,عمر,12,18:30
```

| Column        | Accepted                                                                                                          | Refused                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `order_id`    | 1 to 64 characters. Always text, so `0042` is not `42`                                                            | Empty, or with invisible characters                                   |
| `customer`    | 1 to 80 characters in any language. Spaces at the ends are removed                                                | Empty, with invisible characters, or damaged by a wrong encoding      |
| `quantity`    | A whole number from 1 to 500, in the digits 0 to 9                                                                | `12.5`, `1e3`, `1,200`, a formula                                     |
| `pickup_time` | `HH:MM` on a 24-hour clock. `9:05` and `09:05:00`, as spreadsheets write them, become `09:05`                     | `5:30 PM`, seconds other than 00, a date                              |
| `pickup_date` | Optional, `YYYY-MM-DD`, the same day in every line. It is shown and not stored, because MySide knows one day only | Two different days, because tomorrow's orders would look like today's |
| Any other     | Nothing. Its name is shown as not imported. A price or a phone number therefore never reaches the database        |                                                                       |

Nothing is ever completed in a new order. **Limits:** 1 MB, 200 lines, and 2,000 units for all orders together, with those that are there already. Everything that is wrong is reported at once, up to 20 places, each with line, column and reason.

**The ID** of an order is `box-`, a fingerprint, `-` and the number from the file. The fingerprint is the first 16 hexadecimal digits of the SHA-256 of `[organization, "box", folder]`. Its length is fixed, so the parts cannot run into each
other. The folder is the source, and not the file, because tomorrow's file repeats today's orders. **Another folder or organization therefore makes other orders of the same numbers.** The number stays readable, so that a report names an order as its source does.

## Endpoints

Without the settings for Box, they do not exist (404). Schemas: `packages/contracts/src/order-exchange.ts`.

| Endpoint                           | Does                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /api/imports/orders/files`    | The CSV files in the one folder for orders. No other folder can be named                  |
| `POST /api/imports/orders/preview` | Downloads and judges a file, and stores nothing: `ready`, `conflict` or `invalid`         |
| `POST /api/imports/orders/confirm` | Downloads the same version again, judges it again and stores it, once for each `actionId` |
| `GET /api/reports/orders`, `.csv`  | Every order with what is `completed` and what is `left`, to look at or to download        |
| `POST /api/reports/orders/send`    | Sends the report that the person has seen. Refused if the orders have changed since       |

**Why it is downloaded twice:** nothing with names of customers is kept for a decision that may never come, and the database needs no new table. The version and checksum prove that the person
confirms what the preview showed. If the file or the orders have changed so that it cannot be stored, the answer is `STALE_VERSION`, and the app shows the new preview. Box is asked before the transaction, never in it.

**The report** has customers' names, so the person sees it first and sends it each time. A cell that a spreadsheet would run as a formula gets an apostrophe in front. If an answer is lost and the request
repeated, Box refuses the second file with that name, and the same checksum shows that the report is there.

| Failure                                  | Answer                      | The app says                         |
| ---------------------------------------- | --------------------------- | ------------------------------------ |
| 401, 403 or 404 for the folder           | `PROVIDER_FORBIDDEN`        | Somebody has to check the connection |
| 429                                      | `RATE_LIMITED`, with a time | How long to wait                     |
| Too slow, 5xx, or an unexpected answer   | `PROVIDER_UNAVAILABLE`      | Nothing was changed, try again       |
| The file is not in the folder (any more) | `NOT_FOUND`                 | Choose another one                   |
| A web page, or an answer that is cut off | `PROVIDER_UNAVAILABLE`      | Nothing was changed, try again       |

A report counts as sent only if Box confirms it with `201`. Until 2027-01-01, a page of the gateway with status 200 was taken for a confirmation.

The log has only the kind of failure: never a name, a file or an address.

## Code

| Part                                                      | Where                                                                         |
| --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Any service with files, and the check of its connection   | `modules/files`                                                               |
| Box                                                       | `integrations/box`                                                            |
| Reading and writing CSV, without knowing what it is about | `infrastructure/csv.ts`                                                       |
| Rules, IDs and judging, without network and database      | `modules/orders/import.ts`                                                    |
| Endpoints, report                                         | `modules/orders/exchange.routes.ts`, `report.ts`                              |
| Pages                                                     | `features/exchange`, `app/order-import-page.tsx`, `app/order-report-page.tsx` |

**The datasets (#48) are not needed.** `infrastructure/csv.ts` has the reading of #48 without its names and types of columns. When both are on `main`, #48 should use it and drop its own copy.

**Box needs no change of the database.** Who takes which version: [integration plan](../INTEGRATION.md#next-integrations). **No change for the AI area:** imported orders are ordinary orders, and the agent never reads a file.

## Known limits

- **An imported order cannot be deleted or changed in the app,** and the [reset is refused](../contracts.md#rules) while there is one. The way back is a backup. A conflict is settled in the file.
- **Sarah and John stay beside imported orders,** because the made-up orders are part of every new database.
- **MySide shows one day.** Tomorrow's file would be added to today's orders.
- **A report is not made for coming back.** What came from Box is recognised and adds nothing. The example orders, which every new database has, would be added as new ones, and the preview shows that before.
- Rights in Box are those of the connected account. MySide only limits itself to the two folders.

[download]: https://developer.box.com/reference/get-files-id-content
[upload]: https://developer.box.com/reference/post-files-content
