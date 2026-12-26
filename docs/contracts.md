# Contracts

`packages/contracts` is the only place shared schemas are defined. This page is the authority on
whether each one is final.

- **Provisional:** usable for integration, but may change without a migration. Keep its use behind an
  adapter or service.
- **Approved:** its owner and every consumer agreed in a reviewed PR. Changing it needs the same review.

## Status

| Contract                              | Owner | Status      | Notes                                                             |
| ------------------------------------- | ----- | ----------- | ----------------------------------------------------------------- |
| `HealthResponseSchema`                | API   | Provisional | Used by the web app's connection check                            |
| `ApiErrorResponseSchema`              | API   | Provisional | Body of every error response                                      |
| `OrderSchema`, `OrdersResponseSchema` | API   | Provisional | Migrated from the prototype; deliberately has no financial fields |
| `TaskSchema`                          | Web   | Provisional | Generic renderer fixture                                          |

No contract is approved yet.

## Not defined yet

These are intentionally absent rather than guessed.

| Contract                                         | Owner | Needed by | Task                 |
| ------------------------------------------------ | ----- | --------- | -------------------- |
| ViewSpec                                         | AI    | Everyone  | MS-D02-01            |
| Proposal, simulation result, risk, alternative   | AI    | Web, API  | MS-D02-03            |
| Allocation (trays)                               | AI    | Web, API  | MS-D02-02            |
| Transcribe, preview, apply and complete requests | API   | Web       | MS-D03-03, MS-D03-04 |
| Session identity and permissions                 | API   | Everyone  | MS-D03-02            |
| `/api/me`, `/api/view`, `/api/preferences`       | Web   | AI, API   | MS-D01-04            |

## Conventions

- Export `ThingSchema` and `type Thing = z.infer<typeof ThingSchema>`. Never write the type by hand.
- Use `z.strictObject`, so an undeclared field is rejected instead of leaking.
- Validate at every boundary: request bodies, model output, provider responses, and API responses in
  the browser.
- Wall-clock times are 24-hour `HH:MM` strings; the interface formats them for the locale.
- Import only Zod and local files. Mark a provisional schema and its owner in a comment.
- Test what a schema must reject, not only what it accepts.

## Changing a contract

The owner opens a small PR containing the schema, its tests and the status table above, and names the
affected areas. If you need a change to a contract you do not own, ask its owner.
