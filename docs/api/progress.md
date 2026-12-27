# API and integrations progress

**Next:** finish MS-D03-01. The [requirements check](requirements.md) is done; storage is not on `main`. A draft
exists on `feature/ms-d03-01-services` (PR #8). Agree whether to adopt it before writing another.

| Task      | Status      | Branch                                              |
| --------- | ----------- | --------------------------------------------------- |
| MS-D03-01 | In progress | `feature/ms-d03-01-requirements`: requirements only |
| MS-D03-02 | Planned     |                                                     |
| MS-D03-03 | Planned     |                                                     |
| MS-D03-04 | Planned     |                                                     |
| MS-D03-05 | Planned     |                                                     |
| MS-D03-06 | Planned     |                                                     |

## MS-D03-01 — Requirements check, database and order service

| Criterion                                     | State                                                               |
| --------------------------------------------- | ------------------------------------------------------------------- |
| Contest and provider requirements, with links | Done 2026-12-27: [requirements](requirements.md)                    |
| Schema, repeatable seed, separate test data   | In the draft, by reading it. Its tests were not run for this review |
| `GET /api/orders` reads the database          | In the draft. It also requires a session there, which is MS-D03-02  |
| `recordsVersion` in the same transaction      | In the draft                                                        |

To correct in the draft before accepting it:

- **Two servers that start together can fail with `database is locked`.** The draft sets `journal_mode` before
  `busy_timeout`. A separate test of that sequence failed 26 of 64 simultaneous starts; the reverse order still
  failed 6 of 64. Set the timeout first and retry for a limited time, with a test.
- `pickup_time` accepts any text. Add a check for `HH:MM`.
- No test covers an unavailable database, which must give a safe 500 and never fixture data.
- `CREATE TABLE IF NOT EXISTS` cannot change a table that already exists. Decide how a deployed database is
  upgraded before MS-D03-05.

## Useful starting points

- `GET /api/orders` currently returns an in-memory fixture with no authentication, from
  `apps/api/src/modules/orders`. It is safe only because the data is synthetic.
- Request and response schemas for every planned endpoint, with rules and examples:
  [contracts](../contracts.md).
- Errors: `apps/api/src/middleware/errors.ts`. Environment: `apps/api/src/config/env.ts`.

## Verification evidence

None yet.

## Decisions

None yet.
