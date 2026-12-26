# Architecture

An npm workspaces monorepo with one root lockfile.

| Workspace            | Role                                        | Main technology                                                |
| -------------------- | ------------------------------------------- | -------------------------------------------------------------- |
| `apps/web`           | Browser app                                 | React, Vite, React Router, Tailwind, shadcn/ui, TanStack Query |
| `apps/api`           | HTTP API; also serves the built web app     | Express 5                                                      |
| `packages/contracts` | Shared Zod schemas, types and demo fixtures | Zod only                                                       |

The apps depend on contracts and never on each other. ESLint enforces this for the web app and for
the contracts package.

## Where code goes

Create a directory when it has its first file.

- `apps/web/src`: `app/` (providers, routes), `features/<name>/`, `components/ui/` (shadcn/ui),
  `adapters/` (domain data to renderer), `hooks/`, `lib/`, `i18n/`, `styles/`.
- `apps/api/src`: `modules/<name>/` (`*.routes.ts` for HTTP, `*.service.ts` for logic), `middleware/`,
  `config/`, `integrations/<provider>/`, `infrastructure/` (database, static serving), `lib/`.
- Tests: `tests/` in each workspace. The web app separates `tests/unit` from `tests/e2e`.

## Rendering

```text
records --> adapter --> Dataset ----+
                                    +--> resolvePlan --> registry component
configuration --> RenderPlan -------+
```

- **Adapters** (`apps/web/src/adapters`) are the only code that knows a domain. To show a new kind of
  record, add an adapter; the renderer does not change.
- **`RenderPlan`** is internal to the web app: a component, its fields and a sort order. It is not
  ViewSpec. When ViewSpec is approved, one mapping will turn it into a plan. Visibility rules,
  exceptions and trays are applied before that, by the AI area's code.
- **`resolvePlan`** treats every plan as untrusted. An invalid one is replaced by a plain table with an
  explanation, and it cannot be kept. A component that crashes is contained in the same way.
- **The registry** (`features/renderer/registry.ts`) is the full list of components a configuration can
  select. Data is always rendered as text, never as markup.

## The agent interface

The web app talks to an agent only through `AgentPort` (`apps/web/src/features/agent/agent-port.ts`),
which has two operations: propose a change, and transcribe a recording. Like `RenderPlan`, it is internal
and does not define a shared contract. A labelled sample implements it today; one that calls the API will
replace it. A proposal is held apart from the kept view, so cancelling never has to undo anything.

## Conventions

- **Requests:** the web app calls the API through `apiRequest` in `apps/web/src/lib/api-client.ts`,
  which validates each response against its contract.
- **Text:** interface text lives in `apps/web/src/i18n`. `en.ts` defines the shape and `ar.ts` must match
  it, so a missing translation fails type checking. Use `useI18n` for text, numbers and times, logical
  classes (`ps-`, `end-`) for layout, and `<bdi>` around text that comes from data.
- **Errors:** throw `HttpError` in the API. Anything else becomes a generic 500 and is logged.
- **Configuration:** the API validates environment variables at startup in `config/env.ts`. Add each
  new variable there and to `.env.example`. The browser receives no configuration or secrets.
- **Providers:** each sits behind one small adapter in `apps/api/src/integrations`. Install an SDK
  only when its integration is being built.
- **Contracts are compiled:** the apps use `packages/contracts/dist`. Root scripts build it, and
  `npm run dev` rebuilds it on change.

## Serving

The browser always uses one origin, so there is no CORS configuration.

- **Development:** Vite on port 5173 proxies `/api` to the API. Both read `PORT` from the root `.env`.
- **Production:** after `npm run build`, `npm start` runs the API, which also serves `apps/web/dist`.
  Unknown page routes return the web app; unknown `/api` and `/assets` paths return 404. The API
  binds to `127.0.0.1` by default, so a host must set `HOST=0.0.0.0`.

## Deployment (planned, API)

One application deployment, with SQLite on persistent storage. An ordinary Fly Machine does not
satisfy the Sprites integration. The contest and provider requirements have not been verified yet;
that is part of MS-D03-01.

## Decisions

| Decision                            | Reason                                                                |
| ----------------------------------- | --------------------------------------------------------------------- |
| Node.js 24 LTS                      | Supported by every selected dependency and already in use on the team |
| TypeScript 6.0, not 7               | `typescript-eslint` 8 supports versions below 6.1                     |
| jsdom 29, not the latest            | Later versions need Node.js 24.15                                     |
| Vitest everywhere                   | One test runner; the original `node:test` cases were migrated         |
| All endpoints under `/api`          | One proxy rule and no clash with page routes                          |
| Class merging with the `cn` package | The current shadcn/ui default; replaces `clsx` and `tailwind-merge`   |
