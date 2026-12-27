# Architecture

An npm workspaces monorepo with one root lockfile.

| Workspace            | Role                                        | Main technology                                                |
| -------------------- | ------------------------------------------- | -------------------------------------------------------------- |
| `apps/web`           | Browser app                                 | React, Vite, React Router, Tailwind, shadcn/ui, TanStack Query |
| `apps/api`           | HTTP API; also serves the built web app     | Express 5                                                      |
| `packages/contracts` | Shared Zod schemas, types and demo fixtures | Zod only                                                       |

The apps depend on contracts and never on each other. ESLint enforces every boundary on this page that is
marked **(lint)**.

## Where code goes

Create a directory when it has its first file.

- `apps/web/src`: `app/` (providers, routes), `features/<name>/`, `components/ui/` (shadcn/ui),
  `components/` (shared, no feature knowledge), `adapters/` (domain data to renderer), `hooks/`, `lib/`,
  `i18n/`, `styles/`.
- `apps/api/src`: `modules/<name>/` (`*.routes.ts` for HTTP, `*.service.ts` for logic), `middleware/`,
  `config/`, `integrations/<provider>/`, `infrastructure/` (database, static serving), `lib/`.
- Tests: `tests/` in each workspace. The web app separates `tests/unit` from `tests/e2e`.

### Dependency direction

```text
web:  app -> features -> adapters -> features/renderer -> components, i18n, lib -> contracts
api:  server -> app -> modules/*.routes -> modules/*.service -> infrastructure, integrations -> contracts
```

- Nothing imports `app/`, and the renderer imports no adapter or other feature **(lint)**.
- The API never imports the web app or React, and the web app never imports the API **(lint)**.
- Contracts import only Zod and each other **(lint)**.
- Features do not import each other. A page in `app/` composes them, as `dataset-page.tsx` does with the
  agent and the workspace. Both may use the renderer and the adapters.

### Extending it

| To add                        | Do this                                                                                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| An endpoint                   | Schema in contracts, `modules/<name>` with routes and a service, mount it in `app.ts`, test it |
| A page                        | `features/<name>`, a page in `app/`, a route in `app.tsx`, text in both languages              |
| A field to an existing source | The field name in `ViewSpec`, then the matching adapter                                        |
| A new kind of record          | A `source` in `ViewSpec` and `ViewData`, an adapter, and a case in `adapters/assessed-view.ts` |
| A layout                      | `LayoutSchema`, then a block in the registry; type checking fails until both exist             |
| A provider                    | `integrations/<provider>` in the API, its variables in `config/env.ts`, the SDK only then      |

## Rendering

```text
AssessedView (view, data, simulation, risks) --> adapters/assessed-view --> Dataset + RenderPlan
                                                                                  |
                                              registry component <-- resolvePlan -+
```

- **The server decides, the web app presents.** Allocation, visibility rules, simulation and risks are
  the AI area's code in the API. The browser receives the records that remain and what was hidden.
- **Adapters** (`apps/web/src/adapters`) are the only code that knows a domain. `assessed-view.ts` is the
  only place where ViewSpec becomes something the renderer understands.
- **`RenderPlan`** is internal to the web app: a component, its fields and a sort order.
- **`resolvePlan`** treats every plan as untrusted. An invalid one is replaced by a plain table with an
  explanation, and it cannot be kept. A component that crashes is contained in the same way.
- **The registry** (`features/renderer/registry.ts`) has one component for each layout in the contract.
  Data is always rendered as text, never as markup.

## The agent interface

The web app talks to an agent only through `AgentPort` (`apps/web/src/features/agent/agent-port.ts`):
`preview` answers with the shared `PreviewResponse`, and `transcribe` turns a recording into text.
`api-agent.ts` implements both with the API. `AgentPort.limits` tells people what the agent cannot do yet;
remove it when a real model interprets requests.

A proposal is held apart from the kept view, so cancelling never has to undo anything.

## Shared data in the browser

- Every query is in `apps/web/src/lib/queries.ts`. Orders, tasks and the saved view are read again every few
  seconds, so people see each other's work without reloading.
- `SessionGate` shows sign-in or the app. Changing person removes everything loaded for the last one.
- The person's own language wins over the device's when they sign in. A request to the agent, typed or spoken, can
  be in either language.
- An action sends its ID from `useActionId`, which repeats it when the same action is retried.
- The renderer knows no operations. A page passes `renderAction`, as `orders-page.tsx` does for trays.

## Conventions

- **Requests:** the web app calls the API through `apiRequest` in `apps/web/src/lib/api-client.ts`,
  which validates each response against its contract.
- **Text:** interface text lives in `apps/web/src/i18n`. `en.ts` defines the shape and `ar.ts` must match
  it, so a missing translation fails type checking. Use `useI18n` for text, numbers and times, logical
  classes (`ps-`, `end-`) for layout, and `<bdi>` around text that comes from data.
- **Errors:** throw `new HttpError(code, message)` in the API. The status follows from the code, which
  comes from `ERROR_STATUS` in contracts. Anything else becomes a generic 500 and is logged.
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

| Decision                                        | Reason                                                                                                                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 24 LTS                                  | Supported by every selected dependency and already in use on the team                                                                                                     |
| TypeScript 6.0, not 7                           | `typescript-eslint` 8 supports versions below 6.1                                                                                                                         |
| jsdom 29, not the latest                        | Later versions need Node.js 24.15                                                                                                                                         |
| Vitest everywhere                               | One test runner; the original `node:test` cases were migrated                                                                                                             |
| All endpoints under `/api`                      | One proxy rule and no clash with page routes                                                                                                                              |
| Class merging with the `cn` package             | The current shadcn/ui default; replaces `clsx` and `tailwind-merge`                                                                                                       |
| SQLite holds confirmed preferences              | One private, versioned source of truth per person. Pinecone may hold a derived search copy, never settings, permissions or operational data, and the app works without it |
| The personal locale sets the interface language | The language of a typed or spoken request is independent of it                                                                                                            |
