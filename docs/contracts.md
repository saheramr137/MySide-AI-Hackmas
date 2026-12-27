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

## Left open

Owners decide these while implementing; none of them blocks starting.

- How long a preview is stored (API), and recording limits. The interface stops at 60 seconds.
- How a confirmed preference is suggested during a conversation (AI, MS-D02-05). It will be an addition.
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
