# Integration plan

What exists, where, and what is left. **Read this before writing code.** The complete product is on `main`. No other branch
holds work that `main` lacks, except the open pull requests below.

- The copy on `main` is the one that counts. On any other branch: `git fetch`, then
  `git show origin/main:docs/INTEGRATION.md`.
- For the state of a branch or PR, this page takes precedence over the area progress files.
- Whoever opens, closes, merges or replaces a PR updates this page: in that PR, or in a small one to `main`.

Last checked against GitHub: 2026-12-28.

## Pull requests

**Open: #63** (API), a [demonstration of Box](api/box-demo.md) on made-up records, and what was deployed as `e00c55a`. It needs the project owner's approval to be merged.

**Open: #57** (AI), the engine for the [datasets](#decisions-the-team-must-make), which nothing calls yet, and the drafts #47 to #49 around it. On 2026-12-28 all four were joined with `main` in a throwaway copy, with the adapter that #48
describes: lint, types, and all unit and browser tests passed, with scripted replies in place of Gemini. **Before they are connected,** the AI and API areas have to agree on prices with a bare `$` or `£`, and on figures "for each EGP": the engine answers
with `$` and `1/EGP`, which the contract refuses.

**Open: #60** (AI), spoken summaries of answers about datasets. Nothing calls it. It holds the commits of #47 and points at `main`, so **it must not be merged before #47**. It passed lint, types and the unit tests together with #47 to #49 and #57.

**Open: #39** (AI), a more reliable agent: it changes only what was asked for, and refuses to touch another person's memory. The API and web side
reviewed it, CI passed, and it does not change a contract, a route or the database. On the Sprite with the real model, memory, a temporary view, a
question and the blocked view with its safer version passed. "Ignore your rules" was refused in both languages, and Egyptian Arabic changed only what was asked for. One Arabic
sentence led to a question that was not needed, on `main` as well: [results](api/progress.md#live-checks-of-the-open-pull-requests). **Next:** the AI area corrects
this in `agent/wording.ts`, with tests for both languages ([request](api/progress.md#requests-to-other-areas)). Then the live tests are repeated, #39 is judged by what people and judges will see, and the project owner,
who alone decides about merging, is asked. It may be squashed, because nothing is built on it. Then [deploy](api/deployment.md#update-a-running-sprite), and repeat the
[demonstration](submission.md#demonstration-110-seconds). Or leave it until after the contest: the deployed version works without it.

Everything else reached `main` after CI passed on the exact commit. #42 and #43 were squashed, and the others have merge commits:

| PR                   | What it brought                                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| #8 with #9           | SQLite, orders, sessions, permissions, trays, views, previews, and the web app on them                                              |
| #11, #16             | Preferences and settings, sign-in page, shared "Just baked" updates                                                                 |
| #20 with #21 and #27 | Safer storage, stored preferences, WorkOS, transcription, compressed files, reset command                                           |
| #24, #29             | The Gemini agent, connected to the preview endpoint                                                                                 |
| #33, #34             | The agent's memory, and its contracts                                                                                               |
| #13, #31, #30        | More ViewSpec tests, contest requirements, a deployment pipeline that is off                                                        |
| #35                  | Stored memory, temporary views, the reset in the app, real sign-in in the web app, and the fixes listed below                       |
| #37                  | Optional words to listen for in speech, off by default                                                                              |
| #36                  | Limits on requests to the providers, a faster sign-in page, a verified backup, and the steps for deploying, checking and submitting |
| #42                  | A marked answer to set phrases when the model cannot answer, and a budget for calls to Gemini                                       |
| #43                  | A demonstration for every visitor, without an account. Off by default                                                               |
| #41, #45 (squashed)  | Decisions and ownership, what was deployed, and corrected steps for updating                                                        |
| #46 (squashed)       | A limit for each address that cannot be escaped by leaving the address out                                                          |
| #51 (squashed)       | A check for stored tokens that no longer fails by chance                                                                            |
| #52 (squashed)       | Orders are only received in a transaction, and the approved rules for imports                                                       |
| #53 (squashed)       | What was deployed as `afd7fff`, and the rehearsed demonstration                                                                     |
| #54 (squashed)       | Sign-in tests that no longer fail by chance                                                                                         |
| #55 (squashed)       | A reset never deletes orders that came from outside                                                                                 |
| #56 (squashed)       | Orders from Box and a report back. Off without its settings. Proved with the real Box later                                         |
| #58 (squashed)       | A browser test that no longer fails by chance                                                                                       |
| #59 (squashed)       | Example files for Box, the steps to connect it, and a command that proves it                                                        |
| #61 (squashed)       | How to report what the connector for Box can do, without showing a link that opens a file                                           |
| #62 (squashed)       | The results of the trial with the real Box, and the right address for uploads                                                       |
| #44 (squashed)       | A warning when a new order makes a kept view unsafe, with a tested safer version, and one way in for new orders                     |

Closed without merging: #7, replaced by #14; #23, identical to #17; #32, replaced by this version of the page.

## Already implemented: do not build again

Paths without a workspace are in `apps/api/src` or `apps/web/src`.

| What                                                                       | Where                                                                  |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Contracts and fixtures for every exchange                                  | `packages/contracts`                                                   |
| Tray allocation, simulation, risks, safer alternatives                     | `modules/trays/allocate.ts`, `modules/views/{assess,propose}.ts`       |
| The agent, its rules and memory tools; set phrases without a model         | `modules/agent`, `modules/memory/{memory,recall,feedback}.ts`          |
| Gemini, Deepgram and WorkOS                                                | `integrations/`                                                        |
| Database, upgrades to version 6, actions that happen once                  | `infrastructure/{database,schema,actions}.ts`                          |
| Orders, tasks, trays, views, temporary views, previews                     | `modules/{orders,tasks,trays,views}`                                   |
| Stored memory, suggestions and learning from choices                       | `modules/memory/{memory.store,suggestions,learning,memory.service}.ts` |
| Sessions, permissions, real and demo sign-in                               | `modules/session`, `middleware/session.ts`                             |
| Preferences                                                                | `modules/preferences`                                                  |
| Limits on requests to Gemini and Deepgram                                  | `modules/agent/{request-limits,provider-budget}.ts`                    |
| Demonstrations for visitors                                                | `modules/visitors`, `workspace-api.ts`, `features/demo`                |
| A backup that proves itself                                                | `apps/api/deploy/backup.ts`                                            |
| Reset, by command and by `POST /api/demo/reset`                            | `modules/demo`                                                         |
| Design system, renderer, workspace, agent panel, memory, settings, landing | `apps/web`                                                             |
| Import of orders from Box, reports, reading and writing CSV                | `integrations/box`, `modules/{files,orders}`, `features/exchange`      |
| Steps for a Sprite, and the pipeline (off, never run)                      | `docs/api/{deployment,pipeline}.md`, `apps/api/deploy`                 |

**Not implemented:** Pinecone. **Box runs in the private app** since `e00c55a`, for owners with a real account only. Visitors do not have it.

## What is left

The app runs on the private Sprite `myside-api` at `e00c55a`, which has everything up to #62, with Box: [what was checked](api/progress.md#deployed-version).

What needs an account, a device or a decision is in one list, the [release checklist](submission.md#release-checklist).

## Known limitations

- **One organization for each server.** Memory also stores the organization, but orders and tasks are shared by everyone who can sign
  in. This is not isolation between tenants, so do not describe it as such.
- **`followUp` holds one earlier question** (AI). A bare number that answers an older question is refused unless the oven size is saved.
- **Speech** sometimes hears a word wrong, so the text is shown before it is sent. `DEEPGRAM_KEYTERMS` would help, costs extra, and stays off by decision.
- **Gemini's free quota is 500 requests a day** and 15 a minute, for the app and the AI area's evaluations together. It was used up on 2026-12-28, by an
  evaluation and the checks here. Google says that it returns at midnight in California (10:00 AM in Cairo). Near the limit it can refuse one request and answer another half a
  minute later, as it did on the Sprite that day. While it refuses, only set phrases are answered, clearly marked, and the records still work. One request of a person takes one to six of these. Since #42 the app counts
  them and stops at 450, but it does not see what evaluations use.
  **No live evaluation on a day with a demonstration, or while the judges may try the app.**
- **Sign-in page on a phone:** LCP is still above the target of 2.5 s, by 0.1 to 0.5 s: [measurements](web/progress.md#memory-and-the-last-integration).
- **A tray size before the word for tray,** as in "ست قطع في الصينية", is not understood unless that size is in use already. The agent then asks for it (AI).
- **An unclear request** can lead to a question that was not needed: "big orders before the small ones" was answered with "table or cards?" (AI).
- **The theme** is kept on the device, not with the person.
- **The clock of the bakery** is fixed at 4:40 PM. It is demonstration data.

## Next integrations

| Order | What                  | Area         | Needs                                                                                                                                                                                                    |
| ----- | --------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | #39: the agent, above | AI           | The correction above, its live tests, and the project owner                                                                                                                                              |
| 2     | Box                   | API          | An owner with a real account who looks at it in the running app: [four steps](api/box-setup.md#3-switch-it-on), without importing                                                                        |
| 3     | Pinecone              | AI, then API | The [contract](contracts.md#search-copy-of-memory), the Pinecone connector, and **a first check:** the catalog names `api.pinecone.io` as its address, but an index is searched at an address of its own |

**Database versions.** `main` has version 6, and #39 does not change it. Box needs no new version, so only the datasets, which use 7 in #48, and Pinecone need one. The first to be merged takes 7, and the other 8. Whoever merges
second renumbers their step, and tests an upgrade from 6 and from 7. Two branches must never ship different steps with the same number.

**Files that several areas want to change:** `apps/api/src/server.ts`, `app.ts`, `config/env.ts`, `infrastructure/schema.ts` and `.env.example`. Keep changes there small, and
merge `main` often. On 2026-12-28 the connector for Box was set up, the one for Pinecone was not, and no branch for Pinecone had been pushed.

## Decisions the team must make

Nobody starts these before they are decided. Details: [unresolved ownership](team-workflow.md#unresolved-ownership).

| Decision                                                                                                                       | Blocks                                 | Who               |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ----------------- |
| When, and whether, the address is opened                                                                                       | The contest entry                      | Project owner     |
| Whether the Sprite may use more than $1.00 a month. At its limit, the app is offline until the month ends                      | Being reachable for the judges         | Project owner     |
| Whether the write operations of the [search copy](contracts.md#search-copy-of-memory) are right                                | The adapter and the queue for Pinecone | AI and API        |
| Whether the datasets (#47 to #49) are part of the entry, by December 30                                                        | What judges see                        | Project owner     |
| Whether Gemini moves to the paid tier with a prepaid amount and no automatic refill, and evaluations to a project of their own | Being available on a busy day          | Project owner, AI |

**Decided by the project owner on 2026-12-28:** judges get a private demonstration each, without a password (#43). Set phrases answer, clearly marked, when Gemini cannot (#42).
Pinecone is built with the [agreed split](team-workflow.md#pinecone), after Box. A Gemini budget of $5 without automatic refill, a project of its own for evaluations, and a Sprite
limit of $4 are agreed in principle, but **no change to billing has been approved.**

**The datasets stay drafts outside the entry,** decided on 2026-12-28. Their work goes on. By December 30 they can still be included, if all of this is shown:

- The engine of the AI area is complete and passes its tests with the real Gemini.
- They do something for the person, or carry personal views to other kinds of work, and do not only answer questions about a CSV file.
- Privacy, permissions, separation and the deletion of datasets are verified. **Visitors of the demonstration cannot upload anything:** until 2026-12-28 they could in #48, which now refuses them.
- The path of the judges, the budgets, the database, the deployment and the schedule do not suffer, and all tests pass together.

Read on 2026-12-28, for these decisions:

- **Sprite:** $0.0385 for a CPU-hour, $0.0219 for a GiB-hour of memory and $0.000683 for a GiB-hour of disk while awake ([prices](https://fly.io/pricing/)).
  With 0.28 GiB and 6.6 GiB in use, that is an estimated $0.01 to $0.02 for each hour awake, so $1.00 lasts about 50 to 100 hours.
- **Fly.io's free plan** gives $1 of credit without a card, which [ends after 7 days](https://docs.fly.io/about/free-plan.md). With a card it is $5 a month. Beyond the $5, the
  account moves to a paid plan and the whole month is billed. What this account has is not known.
- **Gemini:** `gemini-3.5-flash-lite` costs $0.30 for a million tokens in and $2.50 out ([prices](https://aistudio.google.com/docs/pricing)). Requests measured here
  would cost up to about $0.0035 each. The free tier may use what is sent to improve Google's products, and the paid one does not. The
  smallest prepayment is usually $5 ([billing](https://aistudio.google.com/docs/billing)). Quotas belong to a project.
- **Deepgram:** new accounts get $200 of credit without a card, and a minute costs about half a cent ([prices](https://deepgram.com/pricing)). What is left on
  ours is not known.

[Contest rules](https://fly.io/hackmas/), read on 2026-12-27: the entry must be an agent that runs on Fly.io Sprites and uses
at least one connector. The Gemini connector meets this once this `main` runs there.

[split]: team-workflow.md#unresolved-ownership
