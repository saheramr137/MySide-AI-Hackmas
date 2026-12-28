# Integration plan

What exists, where, and what is left. **Read this before writing code.** The complete product is on `main`. No other branch
holds work that `main` lacks.

- The copy on `main` is the one that counts. On any other branch: `git fetch`, then
  `git show origin/main:docs/INTEGRATION.md`.
- For the state of a branch or PR, this page takes precedence over the area progress files.
- Whoever opens, closes, merges or replaces a PR updates this page: in that PR, or in a small one to `main`.

Last checked against GitHub: 2026-12-27.

## Pull requests

None is open once the PR that carries this version is merged. Everything reached `main` on 2026-12-27 with merge commits, each
after CI passed on the exact commit:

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
| Limits on requests to Gemini and Deepgram                                  | `modules/agent/request-limits.ts`                                      |
| A backup that proves itself                                                | `apps/api/deploy/backup.ts`                                            |
| Reset, by command and by `POST /api/demo/reset`                            | `modules/demo`                                                         |
| Design system, renderer, workspace, agent panel, memory, settings, landing | `apps/web`                                                             |
| Steps for a Sprite, and the pipeline (off, never run)                      | `docs/api/{deployment,pipeline}.md`, `apps/api/deploy`                 |

**Not implemented:** Pinecone, Box and report export. No contest rule needs them, and the product must not claim them.

## What is left

The app runs on the private Sprite `myside-api` since 2026-12-28, at `3974b3c`: [what was checked](api/live-verification.md).

Everything here needs an account, a device, or a decision that no local check can replace.

| Left (task)                                         | Who can do it | Done when                                                                                                                                |
| --------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Memory in the deployed interface (MS-D02-05)        | Project owner | Part 6 of the [live verification](api/live-verification.md) passes with a real account. Through the API, on a copy, it did on 2026-12-28 |
| A person's speech through Deepgram (MS-D03-04)      | Project owner | English and Egyptian Arabic become text that can be edited. A synthetic voice worked, except that "الصواني" was heard as "الثواني"       |
| WorkOS with both roles, and signing out (MS-D03-02) | Project owner | An owner, a baker, an account without a role, and a cancelled sign-in each end as described                                              |
| Accounts for judges, and opening the address        | Project owner | A judge on another device can sign in: [why this is needed](submission.md#how-judges-get-in)                                             |
| The contest entry                                   | Team          | The [checklist](submission.md) is complete before 11:59 PM Pacific on January 1, 2027                                                    |
| Screen reader, real phone, Arabic wording           | A person      | No serious finding                                                                                                                       |

## Known limitations

- **One organization for each server.** Memory also stores the organization, but orders and tasks are shared by everyone who can sign
  in. This is not isolation between tenants, so do not describe it as such.
- **`followUp` holds one earlier question** (AI). A bare number that answers an older question is refused unless the oven size is saved.
- **Limits on the model** count [requests](contracts.md#limits), not tokens or money. Set a quota with each provider as well.
- **Sign-in page on a phone:** LCP is still above the target of 2.5 s, by 0.1 to 0.5 s: [measurements](web/progress.md#memory-and-the-last-integration).
- **An unclear request** can lead to a question that was not needed: "big orders before the small ones" was answered with "table or cards?" (AI).
- **The theme** is kept on the device, not with the person.
- **The clock of the bakery** is fixed at 4:40 PM. It is demonstration data.

## Decisions the team must make

Nobody starts these before they are decided. Details: [unresolved ownership](team-workflow.md#unresolved-ownership).

| Decision                                                                                         | Blocks                                                 | Who           |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ------------- |
| When, and whether, the address is opened                                                         | The contest entry                                      | Project owner |
| Whether to pay for `DEEPGRAM_KEYTERMS` ($0.0013 a minute), which corrected the Arabic word above | Better Arabic speech only                              | Project owner |
| Whether Pinecone is worth building, with the [proposed split][split]                             | The optional search copy only. Memory works without it | Team          |
| Who builds Box import and report export                                                          | Those features only                                    | Team          |

[Contest rules](https://fly.io/hackmas/), read on 2026-12-27: the entry must be an agent that runs on Fly.io Sprites and uses
at least one connector. The Gemini connector meets this once this `main` runs there.

[split]: team-workflow.md#unresolved-ownership
