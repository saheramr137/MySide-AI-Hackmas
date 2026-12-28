# Team workflow

Which work exists on which branch, and the merge order: [integration plan](INTEGRATION.md).

## Ownership

Work is split into three areas: **Web** (web and workspace), **AI** (AI and simulation) and **API**
(API and integrations).

| Area                                                                                          | Owner |
| --------------------------------------------------------------------------------------------- | ----- |
| `apps/web`: UI, design system, renderer, voice recording, agent panel, settings, e2e tests    | Web   |
| `GET /api/me`, `GET /api/view`, `GET` and `PATCH /api/preferences`                            | Web   |
| AI interpretation, ViewSpec, proposals, model output validation, AI tests and fixtures        | AI    |
| Allocation, simulation, risks and alternatives, preference interpretation and retrieval logic | AI    |
| Authentication, authorization, sessions, permissions                                          | API   |
| Database, persistence, order services, atomic and idempotent updates                          | API   |
| `POST /api/agent/transcribe`, `/api/agent/preview`, `/api/view/apply`, `/api/trays/complete`  | API   |
| `GET /api/orders`, server integration infrastructure, Sprites, deployment                     | API   |

This allocation takes precedence over older product briefs.

### Shared files

| Files                                                  | Rule                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| `packages/contracts/src/*`                             | Each contract's owner, listed in [contracts](contracts.md)         |
| `apps/api/src/app.ts`, `config/env.ts`, `.env.example` | API; others may add their own routes or variables                  |
| `apps/api/src/middleware/*`                            | API                                                                |
| Root configuration, CI, `AGENTS.md`, `docs/*.md`       | Web area maintains; anyone proposes changes by PR                  |
| `package-lock.json`                                    | Never edit by hand; on conflict, take `main` and run `npm install` |
| `docs/web`, `docs/ai`, `docs/api`                      | That area only                                                     |

### Cross-area dependencies

The schemas between areas already exist as a [baseline](contracts.md) with fixtures, so no area waits for
another to start. What remains is behavior:

| Interface                                                                    | Provider | Consumer |
| ---------------------------------------------------------------------------- | -------- | -------- |
| Interpretation, simulation and risk functions called by `/api/agent/preview` | AI       | API      |
| Allocation function called by `/api/trays/complete`                          | AI       | API      |
| Session, view storage and preference storage used by the workspace APIs      | API      | Web      |
| Authorized, finance-free order data used for model input                     | API      | AI       |

### Pinecone

Decided on 2026-12-28. Pinecone holds a search copy of confirmed preferences. What the parts exchange is in the
[contracts](contracts.md#search-copy-of-memory).

| Area | Owns                                                                                                                                                                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI   | The adapter for Pinecone's documents, semantic retrieval and ranking, checking what was retrieved, and evaluating it in both languages                                                                                                      |
| API  | Configuration and secrets on the server, SQLite as the authoritative store, the durable synchronization of confirmed preferences with their corrections and deletions, trusted tenant and user, and the wiring at runtime and in deployment |
| Web  | Coordinating the shared contracts, compatibility of the interface, verifying the parts together, and the final acceptance and release                                                                                                       |

### Box

Decided on 2026-12-28: the API area owns the Box integration and the backend it needs. It comes before Pinecone.

### Unresolved ownership

The team must decide these. Nobody, including an agent, should start them before then.

| Question                                                              | Why it is open                                                                                                                         | Decide before       |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Who builds report export: content, approval interface and Box upload? | No role names it, and it spans all three areas                                                                                         | MS-D03-05           |
| Who holds the Gemini account?                                         | Its quota is known since 2026-12-28: the free tier, with 500 requests a day and 15 a minute for each model. The holder is not recorded | Opening the address |

## Status terms

| Status      | Meaning                                                          |
| ----------- | ---------------------------------------------------------------- |
| Planned     | Not started                                                      |
| In progress | Being worked on, on a named branch                               |
| Implemented | Code complete, but acceptance criteria not all demonstrated      |
| Verified    | Every criterion demonstrated, with evidence in the progress file |
| Blocked     | Cannot continue; the blocker and who can remove it are recorded  |

`tasks.md` defines the work. `progress.md` holds its status, evidence, decisions and next task.

## Delivery workflow

1. Synchronize `main` and check the [integration plan](INTEGRATION.md) for work that already exists. Branch from `main`, or
   from the open branch the plan names: `feature/ms-d01-01-short-name`.
2. Implement the task and update the area's progress file in the same branch, with focused commits.
3. Run `npm run check`, and `npm run test:e2e` when it applies.
4. Push the branch and open a PR that names the area and task.
5. Wait for CI. Fix real failures; never bypass them.
6. Merge only when CI passes and the merge has been authorized by the team member directing the work.
7. Update the integration plan if a PR or branch changed. Synchronize `main` and continue with the next task.

Nobody pushes directly to `main` or force-pushes. The team shares one GitHub account, so GitHub
approvals do not show who reviewed a change. A PR that affects another area needs that area's agreement,
recorded in a comment.

## Commit identity and access

Commits use the agreed shared team identity, set for this repository only:

- Check `git config --local user.email` before the first commit in a clone. If it is empty, ask the team
  for the agreed values. Do not use a personal identity or change the global configuration.
- The commit author does not identify who did the work, and must not be presented as if it does.
- Commits and PRs carry no AI attribution. `.claude/settings.json` turns it off for Claude Code.

To give one clone access as the team account without changing other projects, use Git Credential
Manager with a separate namespace. Credentials stay encrypted in the operating system's store (Windows
Credential Manager on Windows), and other repositories do not see them.

```sh
git config --local credential.namespace myside-hackmas
git config --local credential.https://github.com.username saheramr137
GCM_NAMESPACE=myside-hackmas git credential-manager github login --username saheramr137 --device
```

Never store a token in plain text. The GitHub CLI has its own login, so pass it this credential for a
single command instead of signing in again (Git Bash):

```sh
GH_TOKEN="$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill | sed -n 's/^password=//p')" gh pr list
```
