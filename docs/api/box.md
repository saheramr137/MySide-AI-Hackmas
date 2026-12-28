# Box

**Built, and tested only against a stand-in for Box.** No Box account is connected, so nobody has seen a real download or upload, and nothing may say that MySide works with Box.
What decides that is [below](#connecting-the-account). It follows the approved [rules for importing orders](../contracts.md#importing-orders).

**What it does for a person:** an owner picks a file with orders from a folder in Box, sees what would change, and confirms. Every kept view is tested against the new orders, and whoever has a view
that would now hide urgent work is warned, as in the demonstration. The owner can also see a report of all orders, download it, and send it to Box.

**Who can use it:** only an owner whom WorkOS has signed in. This person has the permission `orders.exchange`, which the server gives and checks again on every request. Demo accounts, bakers and visitors
do not have it, and the app that serves visitors has none of these endpoints.

## Connecting the account

`sprite-env connectors find box` on `myside-api` on 2026-12-28: `match` is `available`, so it can be set up, and nobody has.

| Property | Value                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Sign-in  | OAuth. The project owner approves it in Box, and Fly.io keeps the token. The app never sees it                                       |
| Scope    | `root_readwrite`: **every file that the connected Box account can open,** to read and to write. No smaller one is offered by default |
| Address  | `api.box.com`, through the gateway                                                                                                   |

**So the account decides what is at risk.** The project owner:

1. Makes a **Box account only for MySide**, never a personal one. It holds two folders and nothing else, `MySide orders` and `MySide reports`.
2. Puts the [example](#the-file) below into the first folder as `orders.csv`. Only made-up names.
3. Opens **Connectors, Add connection, Box** in the Fly.io dashboard, signs in with that account and approves.
4. Turns off **Allow all sprites**, gives access to the name prefix `myside-api`, and saves. Until then, every Sprite is refused.
5. Tells the API area the numbers of the two folders: the last part of their addresses in Box. They are settings, not secrets. No password or token is needed, and none should be sent.

Then the API area, on the Sprite, without touching the running app or its data:

1. Reads the address with `sprite-env connectors find box`, and writes `BOX_CONNECTOR_URL` (`<gateway_base_url>/2.0`) and the two folders into a **separate** file of settings.
2. Runs `npm run check:files -w @myside/api` with it. It lists, downloads and sends one small made-up file, says what works, and names no file.
3. Tries the import in a second copy of the app with a **copy of the database.** An imported order cannot be deleted in the app, so the first real import into the live data is a decision of the project owner.

| Open question                                   | Why                                                                                            | What the code does                                                                                                              |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Does a **download** arrive through the gateway? | Box answers with a [redirect][download] to `dl.boxcloud.com`. The gateway may follow it or not | Both work with the stand-in. The server follows it once, only over HTTPS, only to `boxcloud.com`, and sends no credential there |
| Can it **upload**?                              | Box takes files at [`upload.box.com`][upload], and the connector is for `api.box.com`          | `BOX_UPLOAD_CONNECTOR_URL` is an address of its own. Without it, reports can only be downloaded, and the page says so           |
| Does the path begin with `/2.0`?                | It is part of Box's address                                                                    | Both addresses are settings, so no code depends on it                                                                           |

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

Nothing is ever baked in a new order. **Limits:** 1 MB, 200 lines, and 2,000 cookies for all orders together, with those that are there already. Everything that is wrong is reported at once, up to 20 places, each with line, column and reason.

**The ID** of an order is `box-`, a fingerprint, `-` and the number from the file. The fingerprint is the first 16 hexadecimal digits of the SHA-256 of `[organization, "box", folder]`. Its length is fixed, so the parts cannot run into each
other. The folder is the source, and not the file, because tomorrow's file repeats today's orders. **Another folder or organization therefore makes other orders of the same numbers.** The number stays readable, so that a report names an order as its source does.

## Endpoints

Without the settings for Box, they do not exist (404). Schemas: `packages/contracts/src/order-exchange.ts`.

| Endpoint                           | Does                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /api/imports/orders/files`    | The CSV files in the one folder for orders. No other folder can be named                  |
| `POST /api/imports/orders/preview` | Downloads and judges a file, and stores nothing: `ready`, `conflict` or `invalid`         |
| `POST /api/imports/orders/confirm` | Downloads the same version again, judges it again and stores it, once for each `actionId` |
| `GET /api/reports/orders`, `.csv`  | Every order with what is baked and what is left, to look at or to download                |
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

**The database stays at version 6.** So Pinecone or the datasets take 7, whichever is merged first. **No change for the AI area:** imported orders are ordinary orders, and the agent never reads a file.

## Known limits

- **An imported order cannot be deleted or changed in the app,** and the [reset is refused](../contracts.md#rules) while there is one. The way back is a backup. A conflict is settled in the file.
- **Sarah and John stay beside imported orders,** because the made-up orders are part of every new database.
- **MySide shows one day.** Tomorrow's file would be added to today's orders.
- Rights in Box are those of the connected account. MySide only limits itself to the two folders.

[download]: https://developer.box.com/reference/get-files-id-content
[upload]: https://developer.box.com/reference/post-files-content
