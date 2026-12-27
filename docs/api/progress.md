# API and integrations progress

**Next:** MS-D03-01. Begin with the requirements check, because it can change the deployment plan.

| Task      | Status  | Branch |
| --------- | ------- | ------ |
| MS-D03-01 | Planned |        |
| MS-D03-02 | Planned |        |
| MS-D03-03 | Planned |        |
| MS-D03-04 | Planned |        |
| MS-D03-05 | Planned |        |
| MS-D03-06 | Planned |        |

## Useful starting points

- `GET /api/orders` currently returns an in-memory fixture with no authentication, from
  `apps/api/src/modules/orders`. It is safe only because the data is synthetic.
- Request and response schemas for every planned endpoint, with rules and examples:
  [contracts](../contracts.md).
- Errors: `apps/api/src/middleware/errors.ts`. Environment: `apps/api/src/config/env.ts`.

## Verification evidence

Storage hardening on `feature/ms-d03-01-backend-hardening`, on top of the draft in PR #8 (2026-12-27, Windows 11,
Node.js 24.24.0). It is not on `main`.

| Check                                    | Result                                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run check`                          | Passed: 49 contract, 115 API and 52 web tests                                                                |
| `npm run test:e2e`                       | 10 passed, 24 failed, the same tests as before the change: the web app here cannot sign in, which PR #9 adds |
| Simultaneous starts, new file            | 0 of 1,000 failed (before: 39 of 250)                                                                        |
| Simultaneous starts, existing file       | 0 of 800 failed (before: 22 of 200)                                                                          |
| Simultaneous upgrades of an old file     | 0 of 320 failed                                                                                              |
| Two real servers at once, 40 pairs       | 0 of 80 failed (before: 10 of 40)                                                                            |
| Start while the file stays locked        | Fails after 5.1 seconds                                                                                      |
| Request while another process is writing | Reads answer in 4 ms (before: a 500 after 5.3 s). A write gets a safe 500 after 1.1 s                        |

Tests: `apps/api/tests/database.test.ts` and `reliability.test.ts`.

Still open: a waiting write stops the server from answering for up to one second. `readSituation` still passes no
confirmed oven capacity (MS-D03-03).

## Decisions

- 2026-12-27: the schema version is kept in SQLite's `user_version`. Starting the server upgrades an older file in
  one transaction. A record that breaks a new rule stops the upgrade with nothing changed, and a person decides
  how to correct it. A file from a newer version is refused.
- 2026-12-27: a saved view that is unreadable or belongs to another workspace is shown as the original view, with
  its stored version, so that the person can restore or replace it. Reading never changes it.
