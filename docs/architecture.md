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
`api-agent.ts` implements both with the API. `GET /api/agent/status` says whether the server has a model and speech, so the panel never
offers what is not there. A failed model is always reported as one. Only a request that is a set phrase is still answered, marked as not
answered by AI ([limits](contracts.md#limits)).

A proposal is held apart from the kept view, so cancelling never has to undo anything.

## What the server remembers

| Kind                                             | Kept                                                      | Changed by                            |
| ------------------------------------------------ | --------------------------------------------------------- | ------------------------------------- |
| Saved view, for a person and a workspace         | Until replaced                                            | Approving a preview                   |
| Temporary view                                   | 12 hours, in front of the saved view, which never changes | Approving a preview that is "for now" |
| Settings: language, batch capacity               | Until changed                                             | The settings page, or a confirmation  |
| Memory: a layout or a sort, and where it applies | Until corrected or forgotten                              | Confirming a suggestion               |

- **A view and a memory are approved separately.** A model can only suggest either.
- **SQLite is authoritative.** Every row of memory has a person and an organization, both taken from the session and checked again
  after reading. A search index could only rank these rows later, and an answer from one is never trusted by itself.
- **Safety comes last and always wins.** A memory fills in what a request leaves open. The view is then simulated and
  checked with `canApply` like any other.
- **Forgetting** removes the row and the choices it was learned from, and the record of the action holds no copy. The preview in which it was
  suggested is deleted like any other, and the stored answer to an approval may still name a layout or sort that was suggested with it.

## Demonstrations for visitors

Anyone can try the app without an account, if the server offers it (`VISITOR_DEMOS`, off by default). Code: `modules/visitors` in the API, `features/demo`
in the web app.

- **A database for each visitor.** A demonstration is a SQLite file of its own in `demos/`, beside the live one, served by the same `workspaceApi` as real accounts. So
  keeping visitors apart does not depend on a query being right, and no table of the live database is involved.
- **One way in.** The token is in an `HttpOnly`, `SameSite=Strict` cookie, and only its hash is stored. `visitorRoutes` comes before everything about real
  sessions, and answers every request that names a role in a demonstration.
- **Both roles.** The role belongs to the browser tab, so the owner and the team operator can be side by side. This is no loss of protection: the visitor owns the whole
  workspace. What each role may do is still decided by the server.
- **The end.** After four hours, or when the visitor ends it, access stops at once and the file is deleted. A file that cannot be deleted is tried again every five
  minutes and at the next start. While the Sprite sleeps nothing is deleted, but nothing can be read either.
- **An order that arrives.** The visitor can let one made-up urgent order arrive. It goes through `receiveOrders`, like an order from any later import, so the warning about it is the real one.
- **`operations.db`** lists the open demonstrations and counts the calls to providers. It never says who a visitor is.

## Shared data in the browser

- Every query is in `apps/web/src/lib/queries.ts`. Orders, tasks and the saved view are read again every few
  seconds, so people see each other's work without reloading.
- `SessionGate` shows sign-in or the app. Changing person removes everything loaded for the last one.
- The person's own language wins over the device's when they sign in. A request to the agent, typed or spoken, can
  be in either language.
- An action sends its ID from `useActionId`, which repeats it when the same action is retried.
- The renderer knows no operations. A page passes `renderAction`, as `orders-page.tsx` does for batches.

## Conventions

- **Requests:** the web app calls the API through `apiRequest` in `apps/web/src/lib/api-client.ts`,
  which validates each response against its contract.
- **Text:** interface text lives in `apps/web/src/i18n`. `en.ts` defines the shape and `ar.ts` must match
  it, so a missing translation fails type checking. Use `useI18n` for text, numbers and times, logical
  classes (`ps-`, `end-`) for layout, and `<bdi>` around text that comes from data.
- **Errors:** throw `new HttpError(code, message)` in the API. The status follows from the code, which
  comes from `ERROR_STATUS` in contracts. Anything else becomes a generic 500, and its kind and route are logged.
  Never log an error itself, or its message: it can quote records or hold tokens. Use `errorKind`.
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

Every page has a content policy: only the app's own files run or are contacted. The browser tests fail if it blocks anything.
Workspace pages load after sign-in, so the sign-in page does not wait for them.

## Deployment

One durable Fly.io Sprite runs one Node.js process with its SQLite file ([steps](api/deployment.md)). The models are reached through
Sprites connectors, which hold the keys. The [pipeline](api/pipeline.md) is off until the project owner turns it on.

**One organization for each server.** Its members share its orders and tasks. Serving several organizations from one server would need an owner on every record.

**A workspace for each individual,** if the server lets anyone register (`WORKOS_SIGN_UP=open`). Such a person is in no organization, neither here nor at WorkOS, and nothing is created there for them.
Their datasets, conversations, kept views and memories have a tenant of their own, `personal:<user ID>`, and orders and tasks are refused with the role `personal`. A route asks `tenantOf(req)` whose
records a request is about, which comes from the session. So it cannot mix up the two, and no table had to change.

## Decisions

| Decision                                        | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 24 LTS                                  | Supported by every selected dependency and already in use on the team                                                                                                                                                                                                                                                                                                                                                                                                                             |
| TypeScript 6.0, not 7                           | `typescript-eslint` 8 supports versions below 6.1                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| jsdom 29, not the latest                        | Later versions need Node.js 24.15                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Vitest everywhere                               | One test runner; the original `node:test` cases were migrated                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| All endpoints under `/api`                      | One proxy rule and no clash with page routes                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Class merging with the `cn` package             | The current shadcn/ui default; replaces `clsx` and `tailwind-merge`                                                                                                                                                                                                                                                                                                                                                                                                                               |
| SQLite holds confirmed preferences and memory   | One private, versioned source of truth per person. Pinecone may hold a derived search copy, never settings, permissions or operational data, and the app works without it                                                                                                                                                                                                                                                                                                                         |
| `node:sqlite` with SQL, not Drizzle ORM         | The original brief named Drizzle. The storage layer needs `BEGIN IMMEDIATE`, locks with a deadline, upgrades that check every record, and backups, which are written and tested directly on SQLite. An ORM would add two dependencies and a native driver and replace tested code without a new ability. All SQL uses parameters and stays in stores and services, and every stored document is parsed with its contract when it is read. Both use the same file format, so this can change later |
| The personal locale sets the interface language | The language of a typed or spoken request is independent of it                                                                                                                                                                                                                                                                                                                                                                                                                                    |
