# Contracts

`packages/contracts` is the only place shared schemas are defined. This page says who owns each one, how
settled it is, and the rules a schema cannot express.

- **Baseline:** set by the project owner before parallel work began, so that every area can build against
  it. Additions follow the normal PR flow. A breaking change needs the agreement of every consumer.
- **Proposed:** an addition that its owner has not agreed to yet.
- **Approved:** also confirmed by its owning area while implementing it.

## Status

Nothing is approved yet. Only the first two endpoints exist; the rest are agreements to build to.

| Endpoint or contract         | Schemas                                           | Owner | Status   | Built by  |
| ---------------------------- | ------------------------------------------------- | ----- | -------- | --------- |
| `GET /api/health`            | `HealthResponse`                                  | API   | Baseline | Exists    |
| `GET /api/orders`            | `OrdersResponse`, `Order`                         | API   | Baseline | Exists    |
| Every error                  | `ApiErrorResponse`, `ERROR_STATUS`                | API   | Baseline | Exists    |
| View configuration           | `ViewSpec`                                        | AI    | Baseline | MS-D02-01 |
| Trays                        | `Tray`, `OrderPortion`                            | AI    | Baseline | MS-D02-02 |
| Simulation and risks         | `AssessedView`, `Simulation`, `Risk`, `canApply`  | AI    | Baseline | MS-D02-03 |
| `POST /api/agent/preview`    | `PreviewRequest`, `PreviewResponse`               | AI    | Baseline | MS-D03-04 |
| `POST /api/agent/transcribe` | Audio body, `TranscribeResponse`                  | API   | Baseline | MS-D03-04 |
| `POST /api/view/apply`       | `ApplyViewRequest`, `ViewResponse`                | API   | Baseline | MS-D03-03 |
| `POST /api/trays/complete`   | `CompleteTrayRequest`, `CompleteTrayResponse`     | API   | Baseline | MS-D03-03 |
| `GET /api/me`                | `MeResponse`, `Permission`                        | API   | Baseline | MS-D01-04 |
| `GET /api/view?workspace=`   | `ViewResponse`                                    | Web   | Baseline | MS-D01-04 |
| `/api/preferences`           | `PreferencesResponse`, `UpdatePreferencesRequest` | Web   | Baseline | MS-D01-04 |
| Generic demo record          | `Task`                                            | Web   | Baseline | Exists    |
| `GET /api/tasks`             | `TasksResponse`                                   | Web   | Proposed | MS-D03-01 |
| `GET /api/session/options`   | `SignInOptions`                                   | API   | Proposed | MS-D03-02 |
| `/api/session`               | `DemoSignInRequest`, `MeResponse`                 | API   | Proposed | MS-D03-02 |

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

## Rules

**Views**

- `source` limits which fields a view can name. Adding a field to a source is the authorization decision,
  so a financial field must never be added to one that a baker can use.
- `WORKSPACE_SOURCES` lists what each workspace may show. Model output outside it is rejected.
- A pickup exception is a visibility rule. It says nothing about baking time.

**Risks**

| Kind                    | When                                                   | Severity |
| ----------------------- | ------------------------------------------------------ | -------- |
| `hides_urgent_orders`   | Hides open work due within 30 minutes, or overdue      | Blocking |
| `hides_later_orders`    | Hides other open work                                  | Warning  |
| `exceeds_oven_capacity` | Capacity is above the person's confirmed oven capacity | Blocking |

- A blocking risk cannot be overridden. A warning can be accepted by the person.
- Every hidden order is reported by exactly one risk, and the counts must match the records. The schemas
  check both, so parse a result before returning it.
- An oven that has really changed is a preference change, confirmed first. It is not a way around a risk.
- Time passes: `GET /api/view` assesses the saved view on every read and may report a new risk.

**Operational actions**

- `POST /api/trays/complete` changes orders and never a view. Preview and apply never change an order.
- The client names a tray, not quantities. The server repeats the allocation at that capacity and records
  version, then updates every portion in one transaction.

**Versions and retries**

- `viewVersion` counts one person's changes to one workspace, from 0. `recordsVersion` counts changes to
  the shared records. A mismatch is `STALE_VERSION`, with nothing changed; the client reads again.
- Both `POST` actions carry an `actionId`. Check it before the version: a repeat returns the original
  result, although the version has moved on. The same ID with different content is `ACTION_ID_REUSED`.
- `PATCH /api/preferences` has no action ID; a retry after success is answered with `STALE_VERSION`.

**Sessions**

- Everything except health requires a session, once MS-D03-02 exists. The person always comes from the
  session. No request has a user ID, and one is never accepted.
- Proposed: `POST /api/session` signs in a synthetic demo account without a password, and `DELETE` signs
  out. It works only while the server listens on its own machine, so it can never be reached from outside.
- `permissions` tells the interface what to offer. The server checks its own copy on every request.
- Another person's preview, or an unknown one, is `NOT_FOUND`.

**Errors**

| Code                   | Meaning                                                 | What the interface does           |
| ---------------------- | ------------------------------------------------------- | --------------------------------- |
| `UNAUTHENTICATED`      | No session, or it has expired                           | Offers sign-in, keeps typed text  |
| `FORBIDDEN`            | Signed in, but not permitted                            | Explains; offers no retry         |
| `STALE_VERSION`        | Something changed since it was read                     | Reads again, asks to review again |
| `PREVIEW_EXPIRED`      | The stored preview is gone, or its records have changed | Offers to run the request again   |
| `UNSAFE_VIEW`          | The view now has a blocking risk                        | Shows the risk                    |
| `ACTION_ID_REUSED`     | An action ID was sent with different content            | Client defect                     |
| `PROVIDER_UNAVAILABLE` | A model or speech provider failed or timed out          | Keeps the request, offers a retry |

An unclear, unsupported or forbidden _request_ is a normal `PreviewResponse`, not an error.

## Proposed: personal memory

From the AI area (MS-D02-05). **The API and Web areas have not agreed yet, and nothing sends or accepts these.** Do not
build on them as if they were settled. Examples: `fixtures/memory.ts`.

| Endpoint or contract       | Schemas                                                                    | Agreement needed | Built by |
| -------------------------- | -------------------------------------------------------------------------- | ---------------- | -------- |
| `GET /api/memory`          | `MemoriesResponse`                                                         | API, Web         | API      |
| `POST /api/memory/decide`  | `DecideMemoryRequest`, `MemoriesResponse`                                  | API, Web         | API      |
| `POST /api/memory/forget`  | `ForgetMemoryRequest`, `MemoriesResponse`                                  | API, Web         | API      |
| `POST /api/agent/preview`  | `PersonalPreviewResponse`; optional `memory` and `temporary` in a proposal | API, Web         | API      |
| `POST /api/view/apply`     | `PersonalApplyViewRequest`; optional `suggestion` in the answer            | API, Web         | API      |
| `GET /api/view?workspace=` | Optional `temporary` in `ViewResponse`                                     | API, Web         | Web, API |

**Switching over.** The optional fields change no existing payload. The two new cases would, because the web app
shows every status but `question` and `failure` as a view, and the API reads every target but `original` as a
preview. So they are in schemas of their own, and each consumer moves when it is ready:

1. Web parses `PersonalPreviewResponse` and handles `memory` before the endpoint sends anything new. This includes the
   optional fields: a web app that ignores `temporary` would let a person save a view that they wanted only for now.
2. API answers with `PersonalPreviewResponse`, and accepts `PersonalApplyViewRequest`, before the web app sends `saved`.
   Files that stop compiling when the cases are merged: `conversation-log.tsx` in the web app, and `previews.store.ts` and
   `views.service.ts` in the API.
3. Then both cases move into `PreviewResponse` and `ApplyViewRequest`, and the two `Personal…` schemas are removed.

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

**API:** store memories and suggestions, build the endpoints, give the agent `personal`, and turn its `MemoryAnswer` into a
suggestion without IDs, versions or owners. **Web:** show a suggestion with its scope, situation and what it replaces, and
two buttons; mark a temporary view and offer the way back; list and forget memories in the settings.

## Left open

Owners decide these while implementing; none of them blocks starting.

- How long a preview is stored (API), and recording limits. The interface stops at 60 seconds.
- How a confirmed preference is suggested during a conversation: [proposed below](#proposed-personal-memory).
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
