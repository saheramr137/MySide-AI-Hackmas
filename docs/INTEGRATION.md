# Integration plan

What exists, where, and what is left. **Read this before writing code.** The complete product is on `main`. No other branch
holds work that `main` lacks, except the open pull requests below.

- The copy on `main` is the one that counts. On any other branch: `git fetch`, then
  `git show origin/main:docs/INTEGRATION.md`.
- For the state of a branch or PR, this page takes precedence over the area progress files.
- Whoever opens, closes, merges or replaces a PR updates this page: in that PR, or in a small one to `main`.

Last checked against GitHub: 2026-12-31.

## Pull requests

**Open, as a draft: the release candidate** (MS-D02-11, all areas), `feature/ms-d02-11-release-candidate`. It holds everything of the seven open PRs below and what was built on them: the hardening of permissions, storage and
errors, the approved landing page and application, spoken answers, the checks of [readings, numbers and hidden values](ai/progress.md#evidence-for-readings-and-numbers), and
[registration](api/progress.md#registration-and-workspaces-that-start-empty), also [without an invitation](api/progress.md#registration-without-an-invitation) (task 2I.4), [voice completed](web/progress.md#speaking-and-listening-completed) (task 2K), [Box checked again offline](api/progress.md#box-checked-again-for-the-release-candidate) (task 2L), [a page for each person from what they have confirmed](ai/personal-memory.md), in six compositions (tasks 2N and 2P), [speech in the language that somebody chooses, and divisions with a reason](ai/progress.md#speech-divisions-with-a-reason-and-a-page-for-each-person) (task 2M), and [answers in sentences with checked plans](ai/progress.md#answers-in-words-and-plans-with-a-reason) (task 2J), with [checks for named amounts and balances](ai/progress.md#named-amounts-balances-and-the-owners-own-file) (task 2J.1) and for [words in another language](ai/progress.md#words-in-another-language-and-values-without-a-telling-name) (task 2J.2). Tasks 2I.3 to 2L are one commit of 2027-01-01. Since 2026-12-31 **no line of work is the default** ([decision](product.md), [what changed](web/progress.md#no-line-of-work-is-the-default)): use orders, units, batches, capacity and deadlines in anything a person or a model reads, and keep the [older names](contracts.md#older-names) in stored data. **Do not build any of this again, and do not merge one of the seven as well.** Whether they are closed is decided with the candidate.

| PR            | Head        | In the candidate                                                                                               |
| ------------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| #47 contracts | `5a986e065` | All commits. 6 of 8 files developed further                                                                    |
| #48 API       | `508d40dec` | All commits. 25 of 30 files developed further                                                                  |
| #49 web       | `8e5464bd9` | All commits. 49 of 57 files developed further, and `select.ts` replaced by the components of the design system |
| #57 engine    | `de0aada14` | All commits. 11 of 28 files developed further                                                                  |
| #60 summaries | `17a7575f7` | All commits. 10 of 17 files developed further                                                                  |
| #68 voice     | `83d54afaf` | All commits. 3 of 10 files developed further                                                                   |
| #69 workspace | `be0a88b44` | All commits. 12 of 37 files developed further                                                                  |

None of the seven has a commit that the candidate lacks. The deployed app has none of this.

Everything else reached `main` after CI passed on the exact commit. #42 and #43 were squashed, and the others have merge commits:

| PR                   | What it brought                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| #8 with #9           | SQLite, orders, sessions, permissions, batches, views, previews, and the web app on them                                                           |
| #11, #16             | Preferences and settings, sign-in page, shared updates of what is done                                                                             |
| #20 with #21 and #27 | Safer storage, stored preferences, WorkOS, transcription, compressed files, reset command                                                          |
| #24, #29             | The Gemini agent, connected to the preview endpoint                                                                                                |
| #33, #34             | The agent's memory, and its contracts                                                                                                              |
| #13, #31, #30        | More ViewSpec tests, contest requirements, a deployment pipeline that is off                                                                       |
| #35                  | Stored memory, temporary views, the reset in the app, real sign-in in the web app, and the fixes listed below                                      |
| #37                  | Optional words to listen for in speech, off by default                                                                                             |
| #36                  | Limits on requests to the providers, a faster sign-in page, a verified backup, and the steps for deploying, checking and submitting                |
| #42                  | A marked answer to set phrases when the model cannot answer, and a budget for calls to Gemini                                                      |
| #43                  | A demonstration for every visitor, without an account. Off by default                                                                              |
| #41, #45 (squashed)  | Decisions and ownership, what was deployed, and corrected steps for updating                                                                       |
| #46 (squashed)       | A limit for each address that cannot be escaped by leaving the address out                                                                         |
| #51 (squashed)       | A check for stored tokens that no longer fails by chance                                                                                           |
| #52 (squashed)       | Orders are only received in a transaction, and the approved rules for imports                                                                      |
| #53 (squashed)       | What was deployed as `afd7fff`, and the rehearsed demonstration                                                                                    |
| #54 (squashed)       | Sign-in tests that no longer fail by chance                                                                                                        |
| #55 (squashed)       | A reset never deletes orders that came from outside                                                                                                |
| #56 (squashed)       | Orders from Box and a report back. Off without its settings. Proved with the real Box later                                                        |
| #58 (squashed)       | A browser test that no longer fails by chance                                                                                                      |
| #59 (squashed)       | Example files for Box, the steps to connect it, and a command that proves it                                                                       |
| #61 (squashed)       | How to report what the connector for Box can do, without showing a link that opens a file                                                          |
| #62 (squashed)       | The results of the trial with the real Box, and the right address for uploads                                                                      |
| #63 (squashed)       | A demonstration of Box on made-up records, and what was deployed as `e00c55a`                                                                      |
| #64 (squashed)       | The checks of Box by a person, and Box completed                                                                                                   |
| #39 (squashed)       | A more reliable agent: it changes only what was asked for, understands batch sizes in both languages, and refuses to touch another person's memory |
| #65 (squashed)       | Round units in a table of batches on narrow screens                                                                                                |
| #66 (squashed)       | What was deployed as `ff1764d`, and the final script of the demonstration                                                                          |
| #67                  | What was deployed as `cf7b08f`, documentation only                                                                                                 |
| #44 (squashed)       | A warning when a new order makes a kept view unsafe, with a tested safer version, and one way in for new orders                                    |

Closed without merging: #7, replaced by #14; #23, identical to #17; #32, replaced by this version of the page.

## Already implemented: do not build again

Paths without a workspace are in `apps/api/src` or `apps/web/src`.

| What                                                                       | Where                                                                  |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Contracts and fixtures for every exchange                                  | `packages/contracts`                                                   |
| Batch allocation, simulation, risks, safer alternatives                    | `modules/trays/allocate.ts`, `modules/views/{assess,propose}.ts`       |
| The agent, its rules and memory tools; set phrases without a model         | `modules/agent`, `modules/memory/{memory,recall,feedback}.ts`          |
| Gemini, Deepgram and WorkOS                                                | `integrations/`                                                        |
| Database, upgrades to version 10, actions that happen once                 | `infrastructure/{database,schema,actions}.ts`                          |
| Orders, tasks, batches, views, temporary views, previews                   | `modules/{orders,tasks,trays,views}`                                   |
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

**Used with the real service on 2027-01-01,** from a computer and with made-up people: the [search copy of memory](contracts.md#search-copy-of-memory) in Pinecone, in the candidate. It is not deployed. **Box runs in the private app** since `e00c55a`, for owners with a real account only. Visitors do not have it.

## What is left

The app runs on the private Sprite `myside-api` at `cf7b08f`, the release candidate, which has everything up to #66: [what was checked](api/progress.md#deployed-version).

What needs an account, a device or a decision is in one list, the [release checklist](submission.md#release-checklist). How the release candidate gets to the Sprite and back, rehearsed offline on 2027-01-01: the [release plan](release-plan.md).

## Known limitations

- **One organization for each server.** Memory also stores the organization, but orders and tasks are shared by all of its members. This is not isolation between organizations, so do not describe it as such. In the
  release candidate, people who register on their own have a [workspace each](architecture.md#deployment) and never see orders or tasks.
- **`followUp` holds one earlier question** (AI). A bare number that answers an older question is refused unless a batch capacity is saved.
- **Speech** sometimes hears a word wrong, so the text is shown before it is sent. `DEEPGRAM_KEYTERMS` would help, costs extra, and stays off by decision.
- **Gemini's free quota is 500 requests a day** and 15 a minute, for the app and the AI area's evaluations together. It was used up on 2026-12-28, by an
  evaluation and the checks here. Google says that it returns at midnight in California (10:00 AM in Cairo). Near the limit it can refuse one request and answer another half a
  minute later, as it did on the Sprite that day. While it refuses, only set phrases are answered, clearly marked, and the records still work. One request of a person takes one to six of these. Since #42 the app counts
  them and stops at 450, but it does not see what evaluations use.
  **No live evaluation on a day with a demonstration, or while the judges may try the app.**
- **Sign-in page on a phone:** LCP is still above the target of 2.5 s, by 0.1 to 0.5 s: [measurements](web/progress.md#memory-and-the-last-integration).
- **An unclear request** can lead to a question that was not needed: "big orders before the small ones" was answered with "table or cards?" (AI).
- **The theme** is kept on the device, not with the person.
- **The clock of the example orders** is fixed at 4:40 PM. It is demonstration data.

## Next integrations

| Order | What                   | Area         | Needs                                                                                                                                                                                                                                                                                 |
| ----- | ---------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Pinecone on the Sprite | API, then AI | It works with the real index from a computer. Needed on the Sprite: `PINECONE_INDEX` and `PINECONE_API_KEY` as secrets of the server. A connector of the catalog leads to `api.pinecone.io`, and an index is searched at an address of its own, so that connector alone is not enough |

**Database versions.** The deployed app has version 6. Version 8 has the questions about data, 9 what somebody has confirmed about themselves, and **10 everything,** with the consent and the queue for the search copy. Two different version 7 exist, that of #48 and one with kept views as well, because a table was added to a step
that was already pushed. So 7 is not used any more, and [version 8](api/deployment.md#upgrade-the-database) takes in both. A pushed step never changes: every change is a new step
with the next number, tested with files from all versions before it.

**Files that several areas want to change:** `apps/api/src/server.ts`, `app.ts`, `config/env.ts`, `infrastructure/schema.ts` and `.env.example`. Keep changes there small, and
merge `main` often. On 2026-12-28 the connector for Box was set up, the one for Pinecone was not, and no branch for Pinecone had been pushed. The code for it came with task 2P.

## Decisions the team must make

Nobody starts these before they are decided. Details: [unresolved ownership](team-workflow.md#unresolved-ownership).

| Decision                                                                                                                       | Blocks                            | Who               |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | ----------------- |
| When, and whether, the address is opened                                                                                       | The contest entry                 | Project owner     |
| Whether the Sprite may use more than $1.00 a month. At its limit, the app is offline until the month ends                      | Being reachable for the judges    | Project owner     |
| Whether the write operations of the [search copy](contracts.md#search-copy-of-memory) are right                                | Turning it on with the real index | AI and API        |
| Whether Gemini moves to the paid tier with a prepaid amount and no automatic refill, and evaluations to a project of their own | Being available on a busy day     | Project owner, AI |

**Decided by the project owner on 2026-12-28:** judges get a private demonstration each, without a password (#43). Set phrases answer, clearly marked, when Gemini cannot (#42).
Pinecone is built with the [agreed split](team-workflow.md#pinecone), after Box. A Gemini budget of $5 without automatic refill, a project of its own for evaluations, and a Sprite
limit of $4 are agreed in principle, but **no change to billing has been approved.**

**The questions about data are part of the hackathon candidate,** decided by the project owner on 2027-01-01. This takes the place of the decision of 2026-12-28 to keep the datasets out of the contest. Pinecone, which that decision left out, was added the same evening at their request. What was
asked for then, and how far it is shown:

- **The engine, with the real Gemini:** 50 questions on 2026-12-31, [with these results](ai/progress.md#answers-in-words-and-plans-with-a-reason). What was corrected afterwards has not met the real model.
- **More than a CSV file:** kept views, answers in words that can be gone on from, and a workspace of one's own.
- **Privacy, permissions, separation and deletion** are tested, with stand-ins for the providers. Visitors of the demonstration cannot upload anything.
- **The path of the judges, the database and the deployment** were rehearsed [offline only](release-plan.md#what-was-rehearsed). All tests pass together.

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
