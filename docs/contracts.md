# Contracts

`packages/contracts` is the only place shared schemas are defined. This page says who owns each one, how
settled it is, and the rules a schema cannot express.

- **Baseline:** set by the project owner before parallel work began, so that every area can build against
  it. Additions follow the normal PR flow. A breaking change needs the agreement of every consumer.
- **Proposed:** an addition that its owner has not agreed to yet.
- **Approved:** also confirmed by its owning area while implementing it.

## Status

Every endpoint below exists and is used by the web app. "Approved" marks those that both sides have implemented and tested together.

| Endpoint or contract         | Schemas                                           | Owner | Status   |
| ---------------------------- | ------------------------------------------------- | ----- | -------- |
| `GET /api/health`            | `HealthResponse`                                  | API   | Approved |
| `GET /api/orders`            | `OrdersResponse`, `Order`                         | API   | Approved |
| Every error                  | `ApiErrorResponse`, `ERROR_STATUS`                | API   | Approved |
| View configuration           | `ViewSpec`                                        | AI    | Approved |
| Batches                      | `Tray`, `OrderPortion`                            | AI    | Approved |
| Simulation and risks         | `AssessedView`, `Simulation`, `Risk`, `canApply`  | AI    | Approved |
| `POST /api/agent/preview`    | `PreviewRequest`, `PersonalPreviewResponse`       | AI    | Approved |
| `POST /api/agent/transcribe` | Audio body, `?language=`, `TranscribeResponse`    | API   | Approved |
| `GET /api/agent/status`      | `AgentStatus`                                     | API   | Approved |
| `POST /api/view/apply`       | `PersonalApplyViewRequest`, `ViewResponse`        | API   | Approved |
| `POST /api/trays/complete`   | `CompleteTrayRequest`, `CompleteTrayResponse`     | API   | Approved |
| `POST /api/demo/reset`       | `ResetDemoRequest`, `OrdersResponse`              | API   | Approved |
| `POST /api/demo/start`       | `MeResponse`, `DEMO_ROLE_HEADER`, `DemoRole`      | API   | Proposed |
| `POST /api/demo/order`       | `ArriveDemoOrderRequest`, `OrdersResponse`        | API   | Approved |
| `/api/imports/orders/*`      | `OrderFilesResponse`, `OrderImportPreview`, …     | API   | Proposed |
| `/api/reports/orders*`       | `OrderReport`, `SendOrderReportRequest`           | API   | Proposed |
| `safer` in `ViewResponse`    | `ViewResponse`, `UseSaferViewRequest`             | Web   | Approved |
| `GET /api/me`                | `MeResponse`, `Permission`                        | API   | Approved |
| `GET /api/view?workspace=`   | `ViewResponse`                                    | Web   | Approved |
| `/api/preferences`           | `PreferencesResponse`, `UpdatePreferencesRequest` | Web   | Approved |
| `GET /api/memory`            | `MemoriesResponse`                                | AI    | Approved |
| `POST /api/memory/decide`    | `DecideMemoryRequest`, `MemoriesResponse`         | AI    | Approved |
| `POST /api/memory/forget`    | `ForgetMemoryRequest`, `MemoriesResponse`         | AI    | Approved |
| `GET /api/tasks`             | `TasksResponse`, `Task`                           | Web   | Approved |
| `GET /api/session/options`   | `SignInOptions`                                   | API   | Approved |
| `/api/session`               | `DemoSignInRequest`, `MeResponse`                 | API   | Approved |

`@myside/contracts/fixtures` has a valid example of every exchange above, tested against its schema.
Build and test against these before the other side exists.

## How a view is changed

```text
request --> preview --> question | failure
                    --> success | warning --> person decides --> apply --> ViewResponse
```

1. **Preview** returns an `AssessedView`: the `ViewSpec`, the records it leaves, a simulation and its
   risks. It stores the result under `previewId` for that person and changes nothing else.
2. **Apply** names a stored preview and an option. It carries no view, so nothing untested can be applied.
3. The server loads the preview for the current person and refuses if `expectedViewVersion` is old
   (`STALE_VERSION`), the records have changed since (`PREVIEW_EXPIRED`), or, after assessing the view
   again, `canApply` is false (`UNSAFE_VIEW`).

`target: "original"` returns to the original view and needs no preview.

**When the records change under a kept view:** a new order can make a view unsafe that hid nothing when it was approved. `GET /api/view` then has `safer`, the nearest
version that may be used, tested on the same records. It is absent if there is none. `target: "safer"` uses it. The request carries no view: the server works it out again, and answers `STALE_VERSION` if
`expectedViewVersion` or `expectedRecordsVersion` is old. A view for now stays for now, and nothing is learned from the choice. The view never changes by itself.

## Older names

Some names are older than the words that people read. They are stored in databases that exist, or part of the API, so they stay. **None of them may reach a person or a model,** except the columns of a file that a person prepares:
the web app has words of its own for them, and `modules/agent/model-names.ts` translates them for the model in both directions.

| Name                                                                                         | What people read             | Why it stays                                                                                   |
| -------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Role `baker`, its permission `trays.complete`, demo account `user-baker`, `?demo=baker`      | Team operator                | Roles in WorkOS and in stored accounts. A new name would need new roles there, for real people |
| `trays`, `full_trays_only`, `keepPickupsWithinMinutes`, `pickup` and `baked` in a `ViewSpec` | Batches, deadline, completed | Kept views, previews and memories are stored with them                                         |
| Unit `cookies` in a simulation                                                               | Units                        | Stored with previews                                                                           |
| `ovenCapacity`, column `oven_capacity`, risk `exceeds_oven_capacity`                         | Batch capacity               | Stored preferences and previews                                                                |
| `POST /api/trays/complete`, `trayNumber`                                                     | Completing a batch           | The address and body of a request that both sides agree on                                     |
| `pickup_time` and `pickup_date` in a file with orders                                        | Due                          | Files that people have already prepared for the import                                         |

The report of orders has the column `completed` since 2026-12-31. It was `baked` before, in the file, in the reports in Box and in `rows` of `GET /api/reports/orders`:

- **Nothing in MySide needs the older name.** The import of orders leaves out both, so an older report can still come back as orders. The column is where it was, between `quantity` and `left`.
- **What reads the file by this name breaks,** such as a formula or a program of somebody's own. Reports that are already in Box keep `baked`, so one folder has both.
- **A page from before,** still open while the server is replaced, cannot show the report until it is loaded again.

## Rules

**Views**

- `source` limits which fields a view can name. Adding a field to a source is the authorization decision,
  so a financial field must never be added to one that a team operator can use.
- `WORKSPACE_SOURCES` lists what each workspace may show. Model output outside it is rejected.
- A deadline exception is a visibility rule. It says nothing about how long the work takes.

**Risks**

| Kind                    | When                                                      | Severity |
| ----------------------- | --------------------------------------------------------- | -------- |
| `hides_urgent_orders`   | Hides open work due within 30 minutes, or overdue         | Blocking |
| `hides_later_orders`    | Hides other open work                                     | Warning  |
| `exceeds_oven_capacity` | Capacity is above the batch capacity the person confirmed | Blocking |

- A blocking risk cannot be overridden. A warning can be accepted by the person.
- Every hidden order is reported by exactly one risk, and the counts must match the records. The schemas
  check both, so parse a result before returning it.
- A capacity that has really changed is a preference change, confirmed first. It is not a way around a risk.
- Time passes: `GET /api/view` assesses the saved view on every read and may report a new risk.

**Operational actions**

- `POST /api/trays/complete` changes orders and never a view. Preview and apply never change an order.
- The client names a batch (`trayNumber`), not quantities. The server repeats the allocation at that capacity and records
  version, then updates every portion in one transaction.

- New orders have one way in, `receiveOrders` in `modules/orders/intake.ts`. It is called in a transaction, raises `recordsVersion` once, and refuses an ID that exists.
  Every import uses it, as [agreed for Box](#importing-orders). Nobody has to be told about a new order, because every saved view is tested again when it is read.
- `POST /api/demo/reset` needs the permission `demo.reset`, which only an owner has. The orders and the tasks return to their start for everyone who shares them.
  Beyond that it reaches only what the person who asks has of these examples: their own view of them, and views that were proposed or shown for a while. **Everything else stays, also theirs:**
  imported data, files that are not confirmed yet, conversations and kept views of them, preferences, offered or confirmed, memories and sign-ins. Nothing of somebody else is touched, also not
  if both are owners. The two demo accounts, and the two roles of a visitor, belong to nobody in particular, so their views go back together. It raises every version instead of returning it to
  the first. **It never deletes an order that came from outside:** while there is one, it answers `RECORDS_PROTECTED` and changes nothing.
  Orders that MySide made up are known by their IDs (`isExampleOrder`), so a new source is protected without doing anything. The command follows the same rule.

**Versions and retries**

- `viewVersion` counts one person's changes to one workspace, from 0. `recordsVersion` counts changes to
  the shared records. A mismatch is `STALE_VERSION`, with nothing changed; the client reads again.
- Both `POST` actions carry an `actionId`. Check it before the version: a repeat returns the original
  result, although the version has moved on. The permission is checked before that, so whoever has lost it gets no earlier result either. The same ID with different content is `ACTION_ID_REUSED`.
- `PATCH /api/preferences` has no action ID; a retry after success is answered with `STALE_VERSION`.

**Sessions**

- Everything except health and sign-in requires a session. The person always comes from the
  session. No request has a user ID, and one is never accepted.
- `POST /api/session` signs in a synthetic demo account without a password, and `DELETE` signs
  out. It works only while the server listens on its own machine, so it can never be reached from outside. Real people open
  `/api/session/sign-in`. When the optional `signUp: true` appears in `GET /api/session/options`, they
  can open `GET /api/session/sign-up` to register through AuthKit: only with an invitation, or anyone if `openSignUp: true` is there too. Both routes use the same callback, the same checks
  and one-time state. Success leads to `/data`, and anything else to `/data?signin=` with one of these: `denied` (no access), `unverified` (the email address is not confirmed), `full` (no room for a
  new account) or `failed` (anything that can be tried again).
  The extra options require matching web and API versions. A workspace without demo accounts omits `demo.reset`.
- **A real person is one of two kinds,** which the server finds out at WorkOS at each sign-in. No request can choose it, and a session never changes from one to the other:

  | Kind       | Who                                                                                                               | Role                                                               | Records                                                       |
  | ---------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
  | Member     | Has an active membership in the organization of this server                                                       | The one that the organization gave: any but these three is refused | The organization's, and within it their own                   |
  | Individual | Only with `openSignUp`: a confirmed email address, not in the organization, and nobody who acts for somebody else | Always `personal`, whatever a token or an address says             | A workspace of their own (`personal:<user ID>` as the tenant) |

  Whoever had a membership that was ended is refused, and is not let in as an individual. An individual who joins the organization is a member from the next sign-in on. What they had alone is kept, and is
  there again if they leave.

- `permissions` tells the interface what to offer. The server checks its own copy on every request. The role of a real person comes from the
  session that WorkOS signed, which is checked each time, and never from the database. With a role that is not in this table nobody can sign in, or go on.
- The server looks again when a model, the speech service or the file service has answered, or an upload has arrived, before it shows or stores anything (`personNow` in `middleware/session.ts`). Whoever has signed out by then gets
  `UNAUTHENTICATED`, a role without the permission gets `FORBIDDEN`, data that is not theirs any more is `NOT_FOUND`, and a role that sees other fields of it gets `STALE_VERSION`.
  **How soon a change at WorkOS is known depends on its access token:** until it expires, the server reads the role from it and asks nobody. Each session has a token of its own.
  The role `personal` and the two permissions for datasets are **proposed** since 2026-12-29 (MS-D02-11). An older web app refuses an answer that has them, so both are deployed together.

  | Permission        | `owner`                                  | `baker` | `personal` | Allows                                                                           |
  | ----------------- | ---------------------------------------- | ------- | ---------- | -------------------------------------------------------------------------------- |
  | `orders.read`     | Yes                                      | Yes     |            | The shared orders and tasks, and views of them                                   |
  | `trays.complete`  |                                          | Yes     |            | Recording a completed batch                                                      |
  | `finance.read`    | Yes                                      |         |            | Nothing yet                                                                      |
  | `demo.reset`      | Yes                                      |         |            | Returning the shared examples to their start                                     |
  | `orders.exchange` | With a real account, if Box is connected |         |            | Orders from Box, and reports to it                                               |
  | `datasets.import` | Not a visitor                            |         | Yes        | Bringing in data of one's own, and settling how it is read                       |
  | `datasets.share`  | Not a visitor                            |         |            | Giving team operators the columns of one's own data that are not marked personal |

- Everything else belongs to the person, whatever the role: opening and deleting one's own data, questions about it, kept views, conversations, memories and settings.
  No role is a way to those of somebody else. There is no demo account with the role `personal`.
- Each workspace of an individual has room of its own: 30 tables and 8 million characters, as the organization has for all of its members together. How many personal accounts there can be:
  `PERSONAL_ACCOUNTS`, 100 by default.
- Another person's preview, or an unknown one, is `NOT_FOUND`.

**Demonstrations for visitors**

- `POST /api/demo/start`, without a body, opens a workspace for this browser, or returns to the one it has. It is `NOT_FOUND` unless the server sets
  `VISITOR_DEMOS`, and `visitorDemo` in `SignInOptions` says so beforehand.
- A request belongs to the demonstration only if the header `x-myside-demo` names a role, `owner` or `baker`. The cookie alone proves the right to it.
  With the header, the server never looks at a real session, and an invalid one is `UNAUTHENTICATED`. Without it, the server never looks at a demonstration.
- `POST /api/demo/order` lets one made-up urgent order arrive, once. It is `NOT_FOUND` for real accounts.
- `MeResponse` then has `demo.expiresAt`. `DELETE /api/session` with the header deletes the demonstration, and signs no real person out.

**Errors**

| Code                   | Meaning                                                                    | What the interface does                  |
| ---------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| `UNAUTHENTICATED`      | No session, or it has expired                                              | Offers sign-in, keeps typed text         |
| `FORBIDDEN`            | Signed in, but not permitted                                               | Explains; offers no retry                |
| `STALE_VERSION`        | Something changed since it was read                                        | Reads again, asks to review again        |
| `PREVIEW_EXPIRED`      | The stored preview is gone, or its records have changed                    | Offers to run the request again          |
| `UNSAFE_VIEW`          | The view now has a blocking risk                                           | Shows the risk                           |
| `ACTION_ID_REUSED`     | An action ID was sent with different content                               | Client defect                            |
| `RECORDS_PROTECTED`    | The reset would delete orders that came from outside                       | Explains; offers no retry                |
| `RATE_LIMITED`         | Too many requests ([limits](#limits)). `Retry-After` says how long to wait | Keeps the request, says how long to wait |
| `PROVIDER_UNAVAILABLE` | A model, speech or file provider failed or timed out                       | Keeps the request, offers a retry        |
| `PROVIDER_FORBIDDEN`   | The provider answers, but MySide has no access there                       | Explains; says who can help              |

An unclear, unsupported or forbidden _request_ is a normal `PreviewResponse`, not an error.

### Limits

Requests to a model (`POST /api/agent/preview`, and a question to `POST /api/datasets/query` that is neither a suggestion nor a follow-up) and to
`POST /api/agent/transcribe` cost money or use up a quota. Each of the two services is counted on its own, before
the provider is asked, so a failed or cancelled request counts too:

| For                    | Limit                                                   |
| ---------------------- | ------------------------------------------------------- |
| One person             | 10 in a minute, and 150 in 24 hours                     |
| Everyone on the server | 500 in 24 hours, or `DAILY_REQUEST_LIMIT`. 0 stops both |

Opening data and trying another target or limit cost time and no money. They are counted for each person on their own: 30 tables in a minute, and 120 tries or changes of a page that is open.

**These limits are shared** between members and individuals. Where anyone can register, strangers can use up the requests of a day for everybody. Each of them gets at most 150.

One request makes one to six calls to the model, and a provider counts calls. So calls are counted too, with every retry, and kept below Gemini's
free tier: 14 in a minute (`MODEL_CALLS_PER_MINUTE`) and 450 in 24 hours (`MODEL_CALLS_PER_DAY`). When Google itself says that the quota is used up or
refuses the key, nothing is sent for at least ten minutes.

**When the model cannot answer,** a request that is one of the set phrases is still understood. The response then has `withoutModel: true`, and the
interface must say that no AI answered. Any other request gets `PROVIDER_UNAVAILABLE`. An answer to a question is never guessed at this way.

**Demonstrations for visitors** have limits of their own:

| For               | Limit                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One demonstration | 4 hours, 40 requests to the model and 40 recordings for both roles together, 600 requests of any kind in a minute                                        |
| Its records       | 16 MB                                                                                                                                                    |
| One address       | 10 new ones in an hour, if `CLIENT_ADDRESS_HEADER` is set. An IPv6 network (/64) counts as one address, and so do all requests without one               |
| All together      | As many at once as `VISITOR_DEMOS` says, 120 new ones in an hour, and 300 calls to the model and 300 recordings in 24 hours (`DEMO_MODEL_CALLS_PER_DAY`) |

The limit of calls in a minute is shared with real accounts.

**Overviews of datasets** cost no money, but the server answers nobody else while it reads a table. One person can have 30 calculated in a minute, with a real account or in a
demonstration. This is counted apart from the services above, and before the table is read, so one that fails counts too. What is [kept](api/datasets.md#what-is-kept-of-an-overview) does not count.

- `GET /api/datasets/:id/discovery`, and a suggestion or a follow-up sent to `POST /api/datasets/query`, then answer `RATE_LIMITED`.
- `GET /api/datasets/:id` still answers, also when the calculation fails. It says what is certain without the records: `recordCount`, `type` and `unclear` are null.

Set phrases, and everything else in the app, are not limited. Who asked and when is kept
for a day, never what was asked.

## Importing orders

Approved by the project owner on 2026-12-28, for Box and any later source. Built for [Box](api/box.md), proved with the real one in a trial, and running in the private app.

**Rules**

- **All or nothing.** Everything is validated first, and then stored in one transaction together with the check for known orders. After any failure, nothing of the import is there and `recordsVersion` is as before.
- **`receiveOrders` works only in a transaction.** It refuses a call without one, and it never decides about known orders: it refuses the whole batch if an ID exists.
- **One order, one ID,** from three parts: the organization, the source, and the identifier that the source gives. The same number from another source or organization is another order. The ID never comes from a name, a time or a place in the file, which change.
- **Repeating is safe.** The same request happens once (`actionId`), and importing the same file again adds nothing.
- **Nothing that exists is overwritten.** Conflicts are shown and never settled silently.
- **Work that has been done stays.** What is completed belongs to MySide: an import never changes it, and never compares it.
- **The person is told** what was new, what was known already and what conflicts.
- **Only an owner with a real account may import.** The server checks this for every request, also for reading a list of files. A visitor of the demonstration has an owner too, who could be anybody, and can neither upload a file nor reach data outside of the demonstration.

**How each record is judged**

| The record                                                   | Is        | Then                                                                                     |
| ------------------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------- |
| Has an unknown ID                                            | New       | Handed to `receiveOrders`, all new ones in one call, nothing completed                   |
| Has a known ID, and the same customer, quantity and due time | Duplicate | Left out and counted. If there is nothing else, `recordsVersion` does not change         |
| Has a known ID, and another customer, quantity or due time   | Conflict  | **The whole import is refused.** The answer names each order and field, with both values |
| Is there twice in one file                                   | As above  | Compared with the other: the same counts once, a different one is a conflict             |
| Has no identifier, or does not fit `OrderSchema`             | Invalid   | The whole import is refused, with the place in the file                                  |

An order that is missing from a later file stays as it is. Names of customers are shown to the person who imports, and never logged.

A conflict can only be settled at the source today, because no order can be changed or deleted in the app: [known limits](api/box.md#known-limits).

## Personal memory

Agreed by the AI, API and Web areas. Examples: `fixtures/memory.ts`. `PersonalPreviewResponse` and `PersonalApplyViewRequest` extend
`PreviewResponse` and `ApplyViewRequest` with the cases of memory. Both sides use the extended ones, so merging each pair into one
schema is only a cleanup that the AI area may do.

**Rules**

- The person comes from the session. No request has a user or tenant, and a schema refuses one that is added.
- A suggestion saves nothing. The server stores it with its owner and the versions it was based on, and the browser
  names only its ID. Confirming carries out every change in it, or none.
- Memory answers with the existing errors: `STALE_VERSION` if a memory or setting has changed since, `PREVIEW_EXPIRED`
  if the suggestion is too old, `NOT_FOUND` if it is unknown, decided already or another person's.
- Rejecting saves no preference. The server may keep a refused `suggestion` of a view, so as not to repeat it.
- `workspace: null` means every workspace. Sorting always belongs to a workspace that shows its source.
- `when` is data in the person's words. It is shown as text and never followed as an instruction.
- A temporary view is applied like any other and keeps the saved one behind it. The server assesses it again on
  every read, so the browser must not keep it by itself. Applying another view ends it, and so do `saved` and `original`.
- `suggestion` in a `ViewResponse` comes only with the answer to an apply, never from `GET /api/view`.
- A list request has `suggestion: null` and is not a failure. The interface then reads `GET /api/memory`.

**Lifetimes:** a suggestion can be confirmed for one hour. A temporary view ends after 12 hours, or with the next view.

**Retries:** an `actionId` is carried out once, as elsewhere. Its answer is not stored but read again, because a stored answer
would keep a copy of what the person has asked to forget.

### Search copy of memory

Decided on 2026-12-28, [who builds what](team-workflow.md#pinecone). Since 2027-01-01 it also has the situations that somebody has told about their [data](ai/personal-memory.md#situations), as the project owner has asked for. **Tried with the real service on 2027-01-01,** with made-up people on a computer. Not deployed. SQLite decides; the copy only helps to find the right preference.

| Setting         | Value                                                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Index           | `myside-memory`, which exists. Nobody creates another                                                                   |
| Kind            | An index of documents. Its text field makes the vectors, and the index does not keep the text (`store_text: false`)     |
| Region, metric  | AWS `us-east-1`, cosine                                                                                                 |
| Embedding model | `multilingual-e5-large`, 1024 dimensions, made by Pinecone                                                              |
| Text field      | `chunk_text`                                                                                                            |
| API version     | `2026-10`: `/namespaces/{namespace}/documents/{upsert,search,delete}`. The older requests for records are refused by it |

**Finding it** (`integrations/pinecone/{find-index,open-copy}.ts`): `PINECONE_INDEX` and `PINECONE_API_KEY` are enough. The server asks the fixed address `api.pinecone.io` where the index is, whether it is ready and whether it makes vectors from `chunk_text`, and only then sends the key to that address, which has to be a host of `pinecone.io`. This happens beside the start, which never waits for it. After an outage it tries again; what only a person can change is said once. `PINECONE_INDEX_URL` has to be one of the indexes of the key. `PINECONE_CONNECTOR_URL` leads to an index through a connector that holds the key.

**Reading:** `MemoryIndex` in `modules/memory/recall.ts`. It gets a namespace, scopes, a few words, a limit and a signal, and answers with `{ id, version, score }`. **The request itself is never sent.** What leaves is `searchText`: words that it shares with the
person's own conditions, as they stand there, and phrases of a public list (`public-words.ts`) such as "on holiday, time off work", in the order of that list. No name, number, day or record. Without any of them there is no search.

**Writing** (`modules/memory/search-copy.ts`):

| Operation                                      | Meaning                                                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `put({ namespace, id, version, scope, text })` | Replaces the entry `id`. `text` is the condition. `scope` is the workspace, `global`, or `data` for a situation of their data |
| `remove({ namespace, id })`                    | Deletes the entry. Success if there is none                                                                                   |

- **Consent first.** `GET` and `PUT /api/memory/copy` (`MemoryCopyRequest`, `MemoryCopyResponse`): nothing is copied or searched before the person has allowed it on the page "What I remember". Taking it back ends the searching at once, also for an answer that is
  on its way, and everything that was copied is removed. The page says how many entries still wait for that.
- The queue `memory_copy_jobs` in SQLite is written **in the same transaction** as the change of the memory. It holds IDs and no text: the text is read when the job is carried out. So a confirmed change is never lost, and one that was rolled back is never copied.
- Both can be repeated safely. Jobs for one memory are carried out in order, and an older version never replaces a newer one. A failed job is tried again
  later, with waits that grow from 30 seconds to 6 hours. A copy is given up after 8 tries, and a removal never.
- Only the condition of a confirmed preference is copied: never what it wishes, a suggestion, a name, an account ID, an order or a view. **A situation with a number, an address, or a word that stands in the table is never copied** (`mayBeCopied`), and is found by its own words alone.
- The namespace comes from `namespaceOf(owner)` on the server, whose tenant and user come from the session. No request, model or index can name one.
- An answer is a hint. The content is read from SQLite, and an ID that is unknown there or has another version is dropped. So a late deletion
  can never bring a forgotten preference back, and an answer can never grant access.
- Without Pinecone, or after two seconds without an answer, what is here decides alone. Confirming and forgetting never wait for it.
- If the settings are incomplete or wrong, only the copy is off: the server starts and says why, without a value.
- To try it with the real service: `npm run memory:copy` in `apps/api` shows every request, and sends them with `--live`.
- It knows workspaces and scopes, and nothing about any line of work. A visitor of the demonstration has nothing copied. In the code of #43
  each has a database and a tenant `demo-<id>` of its own, so the queue belongs only to the live database, and never to `workspaceApi` for visitors.
- The key never reaches the browser, a log or the repository.

## Questions about datasets

Agreed with the AI area on 2026-12-28. The routes, the pages and the engine come in PRs of their own, so nothing here is on `main` yet except the schemas.

| Endpoint                                         | Schemas                                                         | Owner   | Status   |
| ------------------------------------------------ | --------------------------------------------------------------- | ------- | -------- |
| `GET /api/datasets`, `GET /api/datasets/:id`     | `DatasetListResponse`, `DatasetDetail`                          | API     | Proposed |
| `POST /api/datasets/query`                       | `DatasetQueryRequest`, `DatasetQueryResponse`                   | API, AI | Proposed |
| `GET /api/datasets/:id/focus`                    | `FocusResponse`                                                 | API, AI | Proposed |
| `POST /api/datasets/:id/focus/propose`           | `ProposeFocusRequest`, `ProposeFocusResponse`                   | API, AI | Proposed |
| `POST /api/datasets/:id/focus/{preview,confirm}` | `ConfirmFocusRequest`, `FocusResponse`                          | API, AI | Proposed |
| `POST /api/datasets/:id/focus/explore`           | `ExploreRequest`, `ExploreResponse`                             | API, AI | Proposed |
| `POST /api/datasets/:id/focus/seen`              | `SeenFocusRequest`, nothing                                     | API, AI | Proposed |
| `PUT /api/datasets/:id/focus/{layout,coverage}`  | `LayoutFocusRequest` or `CoverageFocusRequest`, `FocusResponse` | API, AI | Proposed |
| `GET /api/focus`                                 | `FocusList`                                                     | API, AI | Proposed |
| `PATCH`, `DELETE /api/focus/:id`                 | `ChangeFocusRequest`, nothing                                   | API, AI | Proposed |
| `POST /api/focus/start`                          | `HomeRequest`, `HomeResponse`                                   | API, AI | Proposed |
| `POST /api/focus/clear`                          | `ClearFocusRequest`, nothing                                    | API, AI | Proposed |
| `POST /api/datasets/imports`                     | CSV body, `ImportPreview`, `IMPORT_LIMITS`                      | API     | Proposed |
| `POST /api/datasets/imports/:id/confirm`         | `ConfirmImportRequest`, `DatasetSummary`                        | API     | Proposed |
| `GET /api/speech/voices`                         | `SpeechVoices`                                                  | API, AI | Proposed |
| `POST /api/speech/words`                         | `SpeechWordsRequest`, `SpeechWords`                             | API, AI | Proposed |
| `POST /api/speech/audio`                         | `SpeechAudioRequest`, sound or `SpeechSilence`                  | API, AI | Proposed |

- `focus` is what a person has confirmed about themselves: [how it works](ai/personal-memory.md). `DatasetQueryResponse` can be a `focus_proposal`, which changes nothing until it is confirmed, or `focus`, which says something from the
  calculated briefing. `leftOut` in a proposal holds the person's own words that none of its parts is about, and a client has to show them. To confirm or preview, a request names the parts of a proposal and brings no content of its own. `propose` and `PATCH` bring one, which is checked against the columns of this moment and never confirmed by it. `explore` calculates one composition in another way and stores nothing. `intent` in an answer says which composition somebody wants to see, and `view` in a question which one they see.
- `heard` in a question says that it was spoken, with the words that were hard to hear. It can only make the server more careful.
- A speech request names something that the server has calculated and still holds. It never has a text, and any other key is refused. What may not be heard is a `silent` answer with
  status 200, and what is not there or not theirs is `NOT_FOUND`, as everywhere.
- `onDevice: true` asks for words about what the person has imported, and only `/words` knows it. Send it only after a press on "Listen", and only if the browser has a voice of its own for the language. Words marked
  `onlyOnDevice` go to such a voice and nowhere else. `/audio` never has them: [why](ai/voice-intelligence.md#imported-data-read-by-the-device).
- `DatasetQueryRequest` with a `viewId` goes on from a view that the person has kept. Its answer of now begins a new conversation, and no model is asked for it.
- `told` says what an answer shows, in English and Arabic. The server's code makes it from the calculated result, and no model does. Every number in it is one of the result or follows from it. Names and
  values stand between U+2068 and U+2069: show them as text, and leave their digits as they are.
- `followUps` are up to four questions that go on from an answer. The server has calculated each before it offers it. Asking one sends its ID with those of the conversation and the answer, and no model is asked.
  One of somebody else, or of an answer that the conversation no longer keeps, is `NOT_FOUND`. One that has no answer any more is `STALE_VERSION`.
- `sortedBy` names what decides about the order of the lines: a result or a column. It is null if nothing does. A chart of something else has to say so.
- `language` is that of the question, and is left out after a click. `value_matched_by_meaning` says that a word of the person was found under another name, and `average_instead_of_total` that a total was asked
  for and the average is shown, because the values do not add up. `sum_of_unit_values` warns of a sum of prices for one unit,
  and `sum_over_time` of a sum of balances or stock over several moments.
- `quantity` in `ColumnReading` says that plain numbers can be added up. `number_use` in `OpenReading` asks for that: nothing in the values can tell hours from room numbers.
- A request holds words and IDs. Person, organization, role, policy, version, plan, earlier messages, the meaning of a choice and the day are the server's own, and are refused if they
  are sent. Access is checked again for every request.
- `canAsk` is false on a server without the engine. It then answers `PROVIDER_UNAVAILABLE`, and the web app leads nobody to questions. Nothing may answer in the engine's place.
- `value` in a `DatasetFigure` is text, so that no digit is lost: a plain decimal such as `-1250.10`, or a day that exists. Separators, exponents, a leading zero and Arabic digits are refused.
  Null has a `reason`, a value has none, and a missing value is never shown as zero. `unit` is a three-letter currency code, `%` or null. Currencies are given side by side, at least two and
  each once, and never added.
- In a list of records, every row has exactly one cell for each column. A missing value is null.
- `periods` is there whenever something was compared, and never with a list of records. Each has a first and a last day, which may be the same. Which period is earlier is not checked.
- `groupedBy` says how dates were grouped, and `periods` which days were compared. The interface never guesses either from the values.
- `question` is written by a model: plain text, never markup. The choices of a `value_question` come from the server, can be used once, and are `STALE_VERSION` after the data or the access has changed.
- `confirm` refuses a column that is used twice, and two names that look the same to people (`columnNameKey`: capitals, spaces, wide and invisible letters do not count). Only the server knows
  the file, so it checks every index against the import that it stored, in the transaction that saves the dataset.
- Imported columns are `personal` until their owner says otherwise. Nothing is stored before `confirm`, which happens once for each `actionId`.

## Left open

- Owner-only finance contracts. None exist, and no current scenario needs one.

## Conventions

- Export `ThingSchema` and `type Thing = z.infer<typeof ThingSchema>`. Never write the type by hand.
- Use `z.strictObject`, so an undeclared field is rejected instead of leaking.
- Validate at every boundary: request bodies, model output, provider responses, and API responses in
  the browser.
- Wall-clock times are 24-hour `HH:MM` strings; the interface formats them for the locale.
- Test what a schema must reject, not only what it accepts.

## Changing a contract

Open a small PR containing the schema, its fixture, its tests and this page, and name the affected areas.
If you need a change to a contract you do not own, ask its owner.
