# API and integrations progress

**Next:** try sign-in with a real WorkOS account and transcription through a real connector on a Sprite, following
[deployment](deployment.md). Both need the project owner's accounts. Nothing below is on `main` yet.

| Task      | Status      | Branch                                 | What is left                                                    |
| --------- | ----------- | -------------------------------------- | --------------------------------------------------------------- |
| MS-D03-01 | Implemented | `feature/backend-reliability-and-auth` | The requirements page, which is written but not published yet   |
| MS-D03-02 | Implemented | `feature/backend-agent-integration`    | A real WorkOS account, and confirming the roles                 |
| MS-D03-03 | Verified    | `feature/backend-agent-integration`    |                                                                 |
| MS-D03-04 | Implemented | `feature/backend-agent-integration`    | Real speech in both languages. Connecting the agent of PR #24   |
| MS-D03-05 | In progress | `feature/backend-agent-integration`    | Everything that needs a Sprite. Box and reports need a decision |
| MS-D03-06 | In progress | `feature/backend-agent-integration`    | The same checks on the deployed application                     |

## State of each integration

| Integration            | State                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| SQLite                 | Working                                                                                                 |
| WorkOS                 | Built and tested with the real SDK against a stand-in. **Never used with a real account**               |
| Deepgram               | Built and tested against a stand-in, directly and as a connector. **Never used with a real account**    |
| Sprites and connectors | Steps written from the official documentation. **Never run on a Sprite**                                |
| AI model               | Not connected. PR #24 has a Gemini agent; until it is connected, fixed phrases in `phrases.ts` stand in |
| Pinecone, Box, reports | Absent. The team has not decided who builds them                                                        |

## Requests to other areas

**AI**

- `Interpreter` has no place for the question that a request answers. The server checks `answersPreviewId`, but the
  interpreter sees only the new words. Proposed addition to `InterpreterContext`: `answering: { request, question } | null`.
  The original request would then also be stored with its preview. It is not stored now, because nothing reads it.
- An interpreter that throws, takes over 60 seconds or answers in another shape becomes `PROVIDER_UNAVAILABLE`. It is never
  called twice. Only the error's name is logged.

**Web**

- Done: PR #21, with the corrected `people.spec.ts:125` and tests of the real preference store, is merged into PR #20's branch.
- A failed sign-in now returns to `/orders?signin=failed`, or `/orders?signin=denied` for an account without access, where trying
  again does not help. Any other value should be treated as a failure.
- The sign-in button needs to know whether real sign-in is available. Proposed addition to `SignInOptionsSchema`, to be agreed
  before either side builds it: `workos: z.boolean()`. The button opens `/api/session/sign-in`.
- A reset button needs a request schema in `packages/contracts`. `resetDemonstration` is ready to be called by such an
  endpoint; until then the reset is a command.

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

Preview, speech and operations, on `feature/backend-agent-integration`, which joins them with PR #20 after PR #21 was merged
(2026-12-27). The two browser tests that failed in the sections above now pass.

| Check                                  | Result                                                                                                                        |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                        | Passed: 49 contract, 256 API and 64 web tests                                                                                 |
| `npm run test:e2e`                     | 84 passed, in both ways of serving                                                                                            |
| A1 to A8, A10 and A14 over HTTP        | `acceptance.test.ts`, `workflow.test.ts` and `preference-store.test.ts`                                                       |
| Interpreter answers and questions      | `agent-boundary.test.ts`: 11 malformed answers, thrown errors, no answer, and another person's, workspace's or old question   |
| Speech                                 | `transcribe.test.ts`: real HTTP to a stand-in, 8 kinds of provider failure, and cancelling                                    |
| Built server, one-off                  | 21 of 21: restart after a hard stop, reset while running, production without sign-in, partial configuration                   |
| Browser, one-off, both ways of serving | 16 of 16: the oven size survives a reload and a restart, and a recording from the browser becomes text that can be edited     |
| Two servers on one file, one-off       | 150 rounds of 8 simultaneous completions with 2 action IDs, each round reset: one action counted every time. 95% within 17 ms |

## Decisions

- 2026-12-27: the schema version is kept in SQLite's `user_version`. Starting the server upgrades an older file in
  one transaction. A record that breaks a new rule stops the upgrade with nothing changed, and a person decides
  how to correct it. A file from a newer version is refused.
- 2026-12-27, to be confirmed by the team: the WorkOS role slugs are the application's own role names, and only
  members of one configured organization may sign in. Anyone else is refused.
- 2026-12-27: a saved view that is unreadable or belongs to another workspace is shown as the original view, with
  its stored version, so that the person can restore or replace it. Reading never changes it.
- 2026-12-27: a preview is tied to the view that was interpreted, not to the one saved when the answer arrives. If they
  differ, it cannot be applied. A question can be answered more than once, so that a failed answer can be retried.
- 2026-12-27: speech uses Deepgram's multilingual `nova-3` with hints for English and Arabic. Its language detection does not
  know Arabic. Without a connector or a key, the endpoint does not exist and the app offers typing.
- 2026-12-27: resetting raises every version instead of returning it to 1, and keeps past actions, sign-ins and preferences.
