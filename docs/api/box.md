# Plan for Box

**A plan. Nothing of it is built, and no Box account is connected.** It follows the approved [rules for importing orders](../contracts.md#importing-orders). The API area owns
it, and agrees with the web area on what a person sees ([ownership](../team-workflow.md#box)). Written on 2026-12-28.

**What it does for a person:** an owner picks today's orders from a folder in Box, sees what would change, and confirms. Every kept view is tested against the new orders, and whoever has a view
that would now hide urgent work is warned, as in the demonstration. Later, the owner can send a report of the orders back to Box.

## The connector

`sprite-env connectors find box` on `myside-api` on 2026-12-28: `match` is `available`, so it can be set up, and nobody has.

| Property | Value                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Sign-in  | OAuth. The project owner approves it in Box, and Fly.io keeps the token. The app never sees it                                       |
| Scope    | `root_readwrite`: **every file that the connected Box account can open,** to read and to write. No smaller one is offered by default |
| Address  | `api.box.com`, through the gateway                                                                                                   |

**So the account decides what is at risk.** The project owner:

1. Makes a **Box account only for MySide**, never a personal one. It holds two folders, one for orders and one for reports, with synthetic files.
2. Opens **Connectors, Add connection, Box** in the Fly.io dashboard, signs in with that account and approves.
3. Turns off **Allow all sprites**, gives access to the name prefix `myside-api`, and saves. Until then, every Sprite is refused.
4. Optional: limits the [endpoints](https://docs.fly.io/sprites/concepts/connectors#endpoint-allow-and-block-lists) to those below. Fly.io offers this only through its API.
5. Tells the API area the numbers of the two folders. They are settings, not secrets.

### To find out first, before writing the import

These decide whether the connector is enough. They take one small synthetic file and a few requests, once it is connected.

| Question                                        | Why                                                                                                                                           | If not                                                                                             |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Does a **download** arrive through the gateway? | Box answers with a [redirect][download] to `dl.boxcloud.com`. The gateway may follow it or pass it on                                         | The server follows it itself, once, only over HTTPS, only to that host, and without any credential |
| Can it **upload**?                              | Box takes files at [`upload.box.com`][upload], and the connector is for `api.box.com`. Its description promises uploads, but no page says how | The import is built without the export of reports. Fly.io is asked                                 |
| Does the path begin with `/2.0`?                | It is part of Box's address                                                                                                                   | `connector.usage_snippet` shows the form                                                           |

## The file

UTF-8 text with commas, semicolons or tabs, and one line of column names. Columns can be in any order, and capital letters in their names do not matter.

```csv
order_id,customer,quantity,pickup_time
1042,Sarah,4,16:55
1043,عمر,12,17:30
```

| Column        | Becomes                                             | Accepted                                                                                      | Refused                                                               |
| ------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `order_id`    | One part of the ID, below                           | 1 to 64 visible characters. Always text, so `0042` is not `42`                                | Empty                                                                 |
| `customer`    | `customer`. Spaces at the ends are removed          | 1 to 80 characters in any language                                                            | Empty, or with invisible control characters                           |
| `quantity`    | `quantity`                                          | A whole number from 1 to 500, in the digits 0 to 9                                            | `12.5`, `1e3`, `1,200`, a formula                                     |
| `pickup_time` | `pickupTime`                                        | `HH:MM` on a 24-hour clock. `9:05` and `09:05:00`, as spreadsheets write them, become `09:05` | `5:30`&nbsp;`PM`, seconds other than 00, a date                       |
| `pickup_date` | Nothing. MySide knows one day only                  | Optional, `YYYY-MM-DD`. The same day in every row, which the preview shows                    | Two different days, because tomorrow's orders would look like today's |
| Any other     | Nothing. The preview lists its name as not imported | A price or a phone number therefore never reaches the database                                |                                                                       |

`completed` is always 0 for a new order, and is never read from a file. **Limits,** proposed: 1 MB and 200 rows, and 2,000 cookies in all. `OrderSchema` itself has no upper limit for a quantity, and every
cookie is drawn. Everything that is wrong is reported at once, up to 20 places, each with line, column and reason, so that nobody corrects a file one error at a time.

**The ID** of an order is `box-` and the first 32 hexadecimal digits of the SHA-256 of the JSON list `[organization, "box:" + number of the folder, order_id]`. A list keeps the parts apart, so that no
combination of them can be mistaken for another. The folder is the source, and not the file, because tomorrow's file repeats today's orders. Database IDs are unique, so two imports at the
same moment cannot store an order twice either.

## Endpoints, proposed

Each requires a real account with the role `owner`, checked on the server. They are not part of the app that serves demonstrations for visitors. Without the settings for Box they answer 404.

| Endpoint                        | Does                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/imports/box/files`    | Names, times and sizes of the CSV files in the one folder for orders. No other folder can be named                             |
| `POST /api/imports/box/preview` | `{ fileId }`. Downloads and judges the file, and stores nothing                                                                |
| `POST /api/imports/box/confirm` | `{ actionId, fileId, fileVersionId, sha1 }`. Downloads the same version again, judges it again and stores it, in `performOnce` |
| `POST /api/reports/box`, later  | `{ actionId, expectedRecordsVersion }`. Sends the report that the person has seen                                              |

**The preview** answers one of these:

- `ready`: how many are new and how many are known, the new orders, the day, the columns that are left out, and the version of the file.
- `conflict`: each order with its number from the file, the field, the value here and the value in the file. It cannot be confirmed.
- `invalid`: the places that are wrong. It cannot be confirmed.

**Why it is downloaded twice:** nothing with names of customers is kept for a decision that may never come, and the database needs no new table. `sha1` and the version prove that the person
confirms what the preview showed. If the file has changed since, the answer is `STALE_VERSION` and a new preview. The network is used before the transaction, never in it.
Orders can also change between both steps, so the transaction judges every record again. A conflict that is new since the preview refuses everything.

**The report** is a CSV with order number, customer, quantity, baked, left and pickup time. A cell that begins with `=`, `+`, `-` or `@` gets an apostrophe in front, or a spreadsheet would run it.
Its name comes from `actionId`. If an answer is lost and the request repeated, Box refuses the second file with that name (409), and if its `sha1` is the same, the report is there. It sends names of customers to
another service, so the person sees it first and approves it each time.

## Code

| Part                                        | Where                                              | Note                                                                                                                                                         |
| ------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Transaction required by the shared function | `modules/orders/intake.ts`                         | **Done** with this plan, with a test                                                                                                                         |
| Box client: list, download, upload          | `integrations/box`                                 | Like `integrations/deepgram`: a deadline, a size limit while reading, answers validated, and only the kind of failure logged                                 |
| Reading CSV                                 | `readCsv` of #48, moved to `infrastructure/csv.ts` | **Not written a second time.** It is tested, and refuses what it cannot read for certain. A small PR of its own takes it out of the datasets, with its tests |
| Rows to orders, IDs, judging                | `modules/orders/import.ts`                         | Without network and database, so that every rule has a direct test                                                                                           |
| Endpoints                                   | `modules/orders/import.routes.ts`                  | `BOX_CONNECTOR_URL`, `BOX_ORDERS_FOLDER_ID` and `BOX_REPORTS_FOLDER_ID` in `config/env.ts`. All or none                                                      |
| Schemas and fixtures                        | `packages/contracts`                               | First, as a proposal to the web area                                                                                                                         |
| Screens: choose, preview, conflict, result  | Web area                                           | Works like the import of datasets in #49. In English and Arabic                                                                                              |

**The database stays at its version.** The identity is in the ID, and nothing waits for a confirmation. So Box takes no number, and Pinecone or the datasets take 7, whichever is merged first.

**No change for the AI area.** Imported orders are ordinary orders, and the agent never reads a file.

## Order of work

1. The project owner connects Box, as above. The three questions are answered, and the answers written here.
2. Contracts, with the web area. `readCsv` moves.
3. The import with a stand-in for Box, and its tests, below. Then the screens.
4. On the Sprite with synthetic files. Only then does anything say that MySide works with Box.
5. The report, if uploading works.

Tests that must fail without their part: a failure in the middle leaves nothing · the same file twice, and twice at the same moment · each kind of conflict, also after a tray was baked · the same number in another folder and another organization ·
an order that is missing later stays · a file that changes after the preview · a baker, a visitor who is the "owner", and nobody signed in, at every endpoint · a file outside of the folder · a redirect to another host · too large, too slow, 401, 403, 429 and 500 from Box ·
no name of a customer in the log · a kept view that the import makes unsafe.

## Decisions that are still needed

| Decision                                                                                                              | Proposal                                                                                 | Who           |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------- |
| A Box account only for MySide, and connecting it                                                                      | Yes, with synthetic files                                                                | Project owner |
| **"Reset the example records" deletes every order,** and would delete imported ones as well                           | It is refused while imported orders exist                                                | Project owner |
| How an owner starts with an empty bakery. Today Sarah and John are always there, next to imported orders              | Not before the contest: the import is shown next to the example orders                   | Project owner |
| How a conflict is settled                                                                                             | At the source for now: correct the file, then import again                               | Project owner |
| The limits above                                                                                                      | As proposed                                                                              | API and web   |
| Whether Box is part of the entry. The contest does not need it, and the entry closes on January 2 at 9:59 AM in Cairo | Decide when the three questions are answered. It must not change what has been rehearsed | Project owner |

[download]: https://developer.box.com/reference/get-files-id-content
[upload]: https://developer.box.com/reference/post-files-content
