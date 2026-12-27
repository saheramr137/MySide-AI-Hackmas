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

Still open: a waiting write stops the server from answering for up to one second.

Stored preferences (part of MS-D03-02) on `feature/ms-d03-02-preferences`, which joins the work above with PR #11
(2026-12-27). It is not on `main`.

| Criterion                                 | Evidence                                                                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Kept across restarts, private to a person | `preference-store.test.ts`, and the built server stopped and started again                                                                       |
| Late changes refused                      | Two connections changing one version: one succeeds                                                                                               |
| Older files gain the table                | `database.test.ts`; 0 of 320 simultaneous upgrades failed                                                                                        |
| Confirmed oven capacity in assessments    | Preview, approval and `GET /api/view` use the signed-in person's value, or null                                                                  |
| `npm run check`                           | Passed: 49 contract, 146 API and 58 web tests                                                                                                    |
| `npm run test:e2e`                        | 70 passed, 2 failed: one settings test, in both ways of serving, expects a server that cannot store preferences. The Web area needs to update it |

Sign-in with WorkOS AuthKit (the rest of MS-D03-02), same branch, 2026-12-27. **Not yet tried with a real WorkOS
account:** `authkit.test.ts` runs the real SDK against a local stand-in for the WorkOS API.

| Part          | How it works                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| Signing in    | `GET /api/session/sign-in`, then `/api/session/callback`. PKCE, and a state that works once in one browser           |
| Sessions      | The browser holds only an opaque cookie. WorkOS tokens are encrypted in SQLite, checked on every request and renewed |
| Outages       | `PROVIDER_UNAVAILABLE`, and the session is kept. A session that WorkOS has ended is removed                          |
| Demo accounts | Only on this machine, without WorkOS variables and without `NODE_ENV=production`                                     |
| Other sites   | A change is refused unless it comes from the app's own origin                                                        |
| Checks        | `npm run check`: 49 contract, 192 API and 58 web tests passed. `npm run test:e2e`: 70 passed, and the same 2 failed  |

A session that is ended in the WorkOS dashboard works here until its access token expires. Keep that duration short.

To try it, set the variables in `.env.example`, and in the WorkOS dashboard:

1. Application, Redirects: the redirect address `<APP_URL>/api/session/callback`, the sign-in address
   `<APP_URL>/api/session/sign-in`, and `<APP_URL>` as the default sign-out address.
2. Roles: create `owner` and `baker`. The default role `member` has no access.
3. Create one organization, add each person to it with one of these roles, and use its ID.

Needed from the Web area: a button that opens `/api/session/sign-in` when there are no demo accounts. A failed
callback answers with a JSON error, so a page for it has to be agreed as well.

## Decisions

- 2026-12-27: the schema version is kept in SQLite's `user_version`. Starting the server upgrades an older file in
  one transaction. A record that breaks a new rule stops the upgrade with nothing changed, and a person decides
  how to correct it. A file from a newer version is refused.
- 2026-12-27, to be confirmed by the team: the WorkOS role slugs are the application's own role names, and only
  members of one configured organization may sign in. Anyone else is refused.
- 2026-12-27: a saved view that is unreadable or belongs to another workspace is shown as the original view, with
  its stored version, so that the person can restore or replace it. Reading never changes it.
