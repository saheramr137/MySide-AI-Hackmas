# Integration plan

Where all work is, finished or not, and how it reaches `main`. **Read this before writing code.** Much of the
product exists on branches that are not merged yet, so its absence from `main` does not mean it is missing.

- The copy on `main` is the one that counts. On any other branch: `git fetch`, then
  `git show origin/main:docs/INTEGRATION.md`.
- For the state of a branch or PR, this page takes precedence over the area progress files, which their owners update.
- Whoever opens, closes, merges or replaces a PR updates this page: in that PR, or in a small one to `main`.

Last checked against GitHub: 2026-12-27, `main` at `66543a0`.

## Open pull requests

| PR                                                                  | Branch                                    | Into   | Contains                                                                                                                                                                                                                                                                                                                                                                    | State                                                                                                                                                                                          |
| ------------------------------------------------------------------- | ----------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#13](https://github.com/saheramr137/MySide-AI-Hackmas/pull/13) AI  | `feature/ms-d02-01-confirm-viewspec`      | `main` | 45 more ViewSpec contract tests. No production code                                                                                                                                                                                                                                                                                                                         | CI passes. API and Web agreed. Conflict in `docs/ai/progress.md` only                                                                                                                          |
| [#8](https://github.com/saheramr137/MySide-AI-Hackmas/pull/8) API   | `feature/ms-d03-01-services`              | `main` | SQLite, order service, sessions and demo sign-in, permissions, tray completion, saving views, previews                                                                                                                                                                                                                                                                      | Draft. [Accepted by the API area](https://github.com/saheramr137/MySide-AI-Hackmas/pull/8#issuecomment-8118779865) as the foundation, with #20 as its follow-up. Browser tests fail without #9 |
| [#9](https://github.com/saheramr137/MySide-AI-Hackmas/pull/9) Web   | `feature/ms-d01-04-workspace-integration` | #8     | The web app on those services: sign-in, saved views, approval, tray completion, offline handling, per-test servers, [demonstration steps](https://github.com/saheramr137/MySide-AI-Hackmas/blob/feature/ms-d01-04-workspace-integration/docs/demo.md)                                                                                                                       | Draft, CI passes                                                                                                                                                                               |
| [#11](https://github.com/saheramr137/MySide-AI-Hackmas/pull/11) Web | `feature/ms-d01-04-preferences`           | #9     | `GET` and `PATCH /api/preferences` behind a `PreferenceStore` interface, settings page, personal language                                                                                                                                                                                                                                                                   | Draft, CI passes. Nothing is stored without the store in #20                                                                                                                                   |
| [#16](https://github.com/saheramr137/MySide-AI-Hackmas/pull/16) Web | `feature/ms-d01-06-demo-experience`       | #11    | New sign-in page, "Just baked" updates for everyone, stable order colors                                                                                                                                                                                                                                                                                                    | Draft, CI passes. **The complete app: run this branch to see it all**                                                                                                                          |
| [#20](https://github.com/saheramr137/MySide-AI-Hackmas/pull/20) API | `feature/backend-reliability-and-auth`    | #11    | Safer SQLite, the preference store with the saved oven size in every assessment, WorkOS sign-in. Through #27 also: safer previews and approval, transcription, the return from a failed sign-in, compressed files, a reset command, [steps for a Sprite](https://github.com/saheramr137/MySide-AI-Hackmas/blob/feature/backend-reliability-and-auth/docs/api/deployment.md) | Draft, CI passes. Contains #21 and #27. Combines with #16 and #24 without Git conflicts, and the whole passes all tests locally                                                                |
| [#29](https://github.com/saheramr137/MySide-AI-Hackmas/pull/29) API | `feature/backend-gemini-integration`      | #20    | The agent of #24 behind `POST /api/agent/preview`, with questions that survive a restart (database version 4)                                                                                                                                                                                                                                                               | Draft. **Contains #24**, so merge that first. Tried on a private Sprite through the Gemini connector                                                                                           |
| [#30](https://github.com/saheramr137/MySide-AI-Hackmas/pull/30) API | `feature/ms-d03-05-deploy-pipeline`       | `main` | A pipeline that can put `main` on the Sprite. **Off**, and merging it does not turn it on                                                                                                                                                                                                                                                                                   | Draft. Needs the Web area's review of `.github/workflows/deploy.yml`                                                                                                                           |
| [#31](https://github.com/saheramr137/MySide-AI-Hackmas/pull/31) API | `feature/ms-d03-01-requirements`          | `main` | The contest and provider requirements, `docs/api/requirements.md`. Documentation only                                                                                                                                                                                                                                                                                       | Draft. Independent of the rest                                                                                                                                                                 |
| [#24](https://github.com/saheramr137/MySide-AI-Hackmas/pull/24) AI  | `feature/ms-d02-04-agent-interpreter`     | `main` | A Gemini agent with tool calling, tested proposals, clarification and retries, in English and Arabic. #29 connects it to the preview endpoint                                                                                                                                                                                                                               | Draft, CI passes. Waits for the AI owner to mark it ready. Tested locally together with #8, #9, #11, #16, #20 and #29; with #13 only `docs/ai/progress.md` conflicts                           |
| [#23](https://github.com/saheramr137/MySide-AI-Hackmas/pull/23)     | `feature/ms-d01-05-living-landing`        | `main` | Nothing new: the title of #24 on a branch that #17 already merged                                                                                                                                                                                                                                                                                                           | Conflicts. Looks opened from the wrong branch, so its author should close it                                                                                                                   |

Closed without merging: [#7](https://github.com/saheramr137/MySide-AI-Hackmas/pull/7), superseded by #14. Do not reuse its
branch.

Merged, but not on `main` yet: [#21](https://github.com/saheramr137/MySide-AI-Hackmas/pull/21), browser tests of saved preferences, and [#27](https://github.com/saheramr137/MySide-AI-Hackmas/pull/27), transcription, safer previews and operation. Both are in #20's branch.
Every other `feature/*` branch on GitHub without an open PR is already merged.

## Merge order

1. **#13**, whenever its owner has resolved the conflict. It is independent of the rest.
2. **The API owner accepts, changes or replaces #8**, recorded as a comment there. Done: accepted on 2026-12-27.
3. **#9 into #8's branch.** Wait for CI there. #8 cannot pass alone: its API needs a session, and only #9 signs in.
4. **#8 into `main`.** API and web services arrive together, so `main` is never broken.
5. **#11 into `main`**, then **#16 into `main`**. Retarget each one first, and wait for CI.
6. **#20 into `main`** after #11. It already contains #27. The order of #20 and #16 does not matter: they have no Git conflicts.
7. **#24 into `main`** when the AI owner marks it ready. It is independent of the steps above.
8. **#29 into `main`** after #20 and #24. Retarget it first. It upgrades the database to version 4, and older servers refuse that file.
9. **#31** at any time. **#30** once the Web area has reviewed its workflow. The pipeline stays off until the project owner turns it on,
   after everything above is on `main`.

Rules for steps 3 to 8:

- **Use "Create a merge commit", not squash.** Tried on 2026-12-27: with merge commits, #11 and #16 have no conflicts. After
  a squash they have 12 and 16.
- Keep every branch until #16, #20 and #29 are merged.
- Do not merge `main` into the middle of the stack by hand unless you carry it up: #8, then #9, #11 and #16.

## Already implemented: do not build again

| What                                                                                                | Where                                                                    |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Contracts and fixtures for every planned exchange                                                   | `main`, `packages/contracts`                                             |
| Tray allocation, simulation, risks, safer alternatives (MS-D02-02, MS-D02-03)                       | `main`, `modules/trays/allocate.ts`, `modules/views/{assess,propose}.ts` |
| The interpreter interface, and set phrases that stand in for a model                                | `main`, `modules/agent/{interpreter,phrases}.ts`                         |
| Design system, renderer, agent panel, voice recording, landing page                                 | `main`, `apps/web`                                                       |
| SQLite schema and seed, order service, record versions (part of MS-D03-01)                          | #8, `infrastructure/database.ts`, `modules/orders`                       |
| Sessions, permissions, demo sign-in on the local machine (part of MS-D03-02)                        | #8, `middleware/session.ts`, `modules/session`                           |
| `POST /api/trays/complete` and `/api/view/apply` with safe retries (MS-D03-03)                      | #8, `modules/{trays,views}`, `infrastructure/actions.ts`                 |
| `POST /api/agent/preview` (part of MS-D03-04)                                                       | #8, `modules/agent/agent.{routes,service}.ts`                            |
| `GET /api/me`, `GET /api/view`, `GET /api/tasks`                                                    | #8                                                                       |
| The AI model: a Gemini agent (MS-D02-04)                                                            | #24, `modules/agent/{workflow,view-agent}.ts`, `integrations/gemini`     |
| Preference store, and the saved oven size in previews and approvals (MS-D03-02)                     | #20, `modules/preferences/preferences.store.ts`                          |
| WorkOS sign-in. The project owner reports one real sign-in; both roles are not tried (MS-D03-02)    | #20, `integrations/workos`, `modules/session`                            |
| A failed sign-in returns to `/orders?signin=failed`, or `?signin=denied` without access (MS-D03-02) | #27, `modules/session/session.routes.ts`                                 |
| Previews tied to the interpreted view, and checked interpreter answers and questions (MS-D03-04)    | #27, `modules/agent/{agent.service,interpret-safely}.ts`                 |
| `POST /api/agent/transcribe`, not yet tried with a real account or connector (MS-D03-04)            | #27, `modules/agent`, `integrations/deepgram`                            |
| Compressed files and a clean stop (MS-D03-05)                                                       | #27, `infrastructure/{web-app,stop}.ts`                                  |
| Resetting the demonstration with a command, `npm run reset -w @myside/api` (MS-D03-06)              | #27, `modules/demo/reset.ts`                                             |
| Steps for running on a Sprite (MS-D03-05)                                                           | #27, updated in #29, `docs/api/deployment.md`                            |
| The agent connected to `POST /api/agent/preview`, with stored questions (MS-D03-04)                 | #29, `modules/agent/model-assistant.ts`                                  |
| Automatic deployment with rehearsal and rollback, off and never run (MS-D03-05)                     | #30, `apps/api/deploy`, `.github/workflows/deploy.yml`                   |
| The requirements check (part of MS-D03-01)                                                          | #31, `docs/api/requirements.md`                                          |
| `GET` and `PATCH /api/preferences`, and the settings page                                           | #11, `modules/preferences`, `features/settings`                          |
| Sign-in, saved views, tray completion and offline handling in the web app                           | #9, refined in #16                                                       |

Paths without a workspace are in `apps/api/src` or `apps/web/src`. Existing in a draft is not acceptance, except
for #8, which the API area has accepted. Work of #27 is in #20's branch. "Not yet tried" means never used with the real service, whatever local tests cover.

**Not implemented anywhere on GitHub:** an endpoint for the reset, Pinecone, Box and report export. A private Sprite runs #16 and #29
together. Nothing is public.
Unpushed work is invisible to everyone else, so push a branch early.

## Where each area continues

Ownership of every file and endpoint: [team workflow](team-workflow.md#ownership). Work outside your area is a request to its
owner, never a commit.

### API and integrations

Owns the server, storage, sessions, integrations and deployment.

1. Carry #8 and #20, then [#29](https://github.com/saheramr137/MySide-AI-Hackmas/pull/29), to `main` in the merge order above.
2. Try transcription with the Deepgram connector, which is set up but not yet used by the app.
3. Sign in with a real WorkOS account as both roles, and sign out.
4. Agree with Web on two contract additions: whether real sign-in is available, and the endpoint for the
   [demonstration reset](https://github.com/saheramr137/MySide-AI-Hackmas/pull/8#issuecomment-8108838176). #20 has the reset itself.
5. Merge [#31](https://github.com/saheramr137/MySide-AI-Hackmas/pull/31), and [#30](https://github.com/saheramr137/MySide-AI-Hackmas/pull/30) after the Web area's review.

### AI and simulation

Owns interpretation, ViewSpec, allocation, simulation and retrieval logic.

1. Merge `main` into #13's branch, resolve `docs/ai/progress.md`, and merge #13.
2. Mark [#24](https://github.com/saheramr137/MySide-AI-Hackmas/pull/24) ready and merge it. Close #23.
3. Review how [#29](https://github.com/saheramr137/MySide-AI-Hackmas/pull/29) calls the agent. One request is open there: `followUp` holds a single earlier question, so a bare number that
   answers an older one is refused unless the oven size is saved.

### Web and workspace

Owns `apps/web` and the endpoints for the current user, view and preferences.

1. No independent feature is left. Keep #9, #11 and #16 passing. #8 is accepted, so they stay on it.
2. When #16 and #20 are together: the button for real sign-in and the page for a failed one. Then connect transcription and the reset, then repeat the tests of the whole flow.

## Open dependencies

What the product still needs from outside the Web area. "Verify" is how the Web area, or anyone, can tell it is done.
Request and response shapes are in the [contracts](contracts.md).

| Needed (task, owner)                                | Provide                                                                                                                                   | Accepted when                                                                        | Connect it in                                                                                          | Verify                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Services: MS-D03-01 to 03, API                      | #8 merged. It is accepted                                                                                                                 | A2, A3, A8, A9, A10 pass on `main`                                                   | Merge order above                                                                                      | `npm run test:e2e` on `main` after #16                                       |
| Preference store: MS-D03-02, API                    | #20 merged                                                                                                                                | A saved oven size survives a restart, and a view that needs a larger tray is refused | Done: the settings page on #11 works with it unchanged                                                 | `preferences.spec.ts` passes: it does on #20                                 |
| Transcription: MS-D03-04, API                       | #20 merged, with a Deepgram connector or key                                                                                              | English and Egyptian Arabic, with size, type and time limits; no key in the browser  | `transcribe` in `features/agent/api-agent.ts` on #9                                                    | Speak both languages into a real microphone, and edit the text               |
| Real sign-in: MS-D03-02, API                        | #20 merged, and whether sign-in is available in `SignInOptions`. The WorkOS account is set up, and the redirect after a failure is in #20 | A visitor on another machine can sign in and out, and a failure is explained         | A button in `features/session/sign-in.tsx` on #16 that opens `/api/session/sign-in`                    | Sign in from a second device on the deployed address, and cancel one sign-in |
| Demonstration reset: MS-D03-06, API                 | #20 merged, and the endpoint [proposed on #8](https://github.com/saheramr137/MySide-AI-Hackmas/pull/8#issuecomment-8108838176)            | Orders, views and versions return to the seed in one transaction                     | A confirmed button in `app/settings-page.tsx` on #11                                                   | Complete a tray, reset, and see 0 of 14 everywhere                           |
| Compressed files: MS-D03-05, API                    | #20 merged                                                                                                                                | Text files arrive with `content-encoding`                                            | Nothing to connect                                                                                     | Lighthouse, mobile: performance 95 and LCP 2.5 s                             |
| Understanding: MS-D02-04, AI, and MS-D03-04, API    | #24 and #29 merged, with the Gemini connector or a key on the server                                                                      | Free requests in both languages become valid views or a question; failures are safe  | Same endpoint. Then remove the "No AI model yet" note: `limits` in `features/agent/api-agent.ts` on #9 | Ask for full trays in words that are not in `phrases.ts`                     |
| Contest entry: MS-D03-05, API after a team decision | The agent on Sprites with a connector                                                                                                     | The rules below are met                                                              | Depends on the decision                                                                                | Read the rules again, against the running entry                              |

## Known limitations

- **On `main`:** the app still runs on the sample agent, without sign-in or saved data. The working product is on #16.
- **Landing page on a phone:** Lighthouse performance 88 and LCP 3.1 s, against targets of 95 and 2.5 s, until #20 is merged.
  Desktop is 100. Measured on local production builds.
- **Not checked by a person:** screen reader, full keyboard pass, real microphone, browsers other than Chromium, the Arabic
  wording. Keyboard use is checked by script on every screen.
- **Never used for real:** Deepgram. Gemini, WorkOS and Sprites have been used on a private Sprite, each only briefly: the evidence is in
  `docs/api/progress.md` on #29. The project owner reports signing in and getting a preview of trays of 6, 6 and 2.
- **An answer that is typed** instead of chosen with a button does not continue the agent's question, and the agent panel still says
  "No AI model yet". Both are in the web app.
- No other independent frontend defect is known.

## Decisions the team must make

Nobody starts these before they are decided. Details: [unresolved ownership](team-workflow.md#unresolved-ownership).

| Decision                                                                      | Blocks                                              | Who            |
| ----------------------------------------------------------------------------- | --------------------------------------------------- | -------------- |
| Confirming the Gemini connector for the entry, and when the address is opened | Eligibility, so this is the most urgent             | Team, then API |
| Who builds the Pinecone adapter, Box import and report export                 | Those features only. The app must work without them | Team           |

[Contest rules](https://fly.io/hackmas/), read on 2026-12-27: the entry must be an agent that runs on Fly.io Sprites and uses
at least one connector, and entries close before midnight PST on January 1, 2027. Demo sign-in works only on the machine
that runs the server, so a public deployment also needs real sign-in.
