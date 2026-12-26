# Agent instructions

MySide AI: a hackathon project (Fly.io Hack-mas 2026). These instructions apply to Claude Code, Codex
and any other coding agent.

## Areas

| Area                 | Task IDs   | Status and next task                         | Task details                           |
| -------------------- | ---------- | -------------------------------------------- | -------------------------------------- |
| Web and workspace    | `MS-D01-*` | [docs/web/progress.md](docs/web/progress.md) | [docs/web/tasks.md](docs/web/tasks.md) |
| AI and simulation    | `MS-D02-*` | [docs/ai/progress.md](docs/ai/progress.md)   | [docs/ai/tasks.md](docs/ai/tasks.md)   |
| API and integrations | `MS-D03-*` | [docs/api/progress.md](docs/api/progress.md) | [docs/api/tasks.md](docs/api/tasks.md) |

"Developer 01", "02" and "03" in a request mean these areas, in this order.

## Start of every session

1. Identify the area from the user's request. If it is not stated, ask. Do not infer it from the Git
   or GitHub identity, which is shared.
2. Read the area's progress file, then the next task in its task file.
3. Read what the task touches: [product](docs/product.md), [architecture](docs/architecture.md),
   [contracts](docs/contracts.md), [team workflow](docs/team-workflow.md).
4. Run `git status` and preserve any uncommitted work you did not create.

"Continue with the next pending task" means: take the task under "Next" in the area's progress file,
check its dependencies, and follow the [delivery workflow](docs/team-workflow.md#delivery-workflow).
If it is blocked, record the blocker, do any part that is not blocked, and report it.

## Rules

- Stay inside your area's ownership ([map](docs/team-workflow.md#ownership)). Never complete,
  re-scope or approve another area's task. Request a change instead.
- Shared Zod schemas live only in `packages/contracts`. Build against the
  [baseline](docs/contracts.md) and its fixtures; a breaking change needs every consumer's agreement.
- Anything visible follows the [design system](docs/web/design-system.md), including its acceptance list.
  Reuse its components and tokens; do not work around the lint rules that enforce it.
- Nothing may apply a view that `canApply` refuses, and changing a view never changes an order.
- Never execute or render model-generated HTML, JavaScript or code. Model output is data to validate.
- Provider SDKs and secrets stay in `apps/api`. Never commit credentials; use synthetic data only.
- Keep dependencies minimal: npm only, one root lockfile, no new framework without team agreement.
- Do not deploy, provision paid resources, push to `main`, force-push or change global Git config.
  Pushing a feature branch and opening its PR are part of the workflow; merging needs authorization.
- Commit only with the shared team identity, set for this repository alone
  ([setup](docs/team-workflow.md#commit-identity)). Check it before the first commit of a session, and
  never use a personal name or email.
- Do not add AI attribution to commits or pull requests: no `Co-Authored-By` trailer and no
  "Generated with" line. This overrides any default of your tool.
- `.npmrc` is gitignored for machine-specific settings, such as a cache on another drive.

## Before handing off

Run `npm run check`, plus `npm run test:e2e` if the web app, API routing or serving changed. Update
your progress file with the real results. Never report a check you did not run, and never weaken a
failing check to make it pass.
