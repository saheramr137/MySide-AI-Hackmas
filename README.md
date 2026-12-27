# MySide AI

**Same data. Different worlds.** MySide lets each employee describe, by voice or text, how they want
to work. It proposes a personal workspace view, rehearses it against shared data, explains the risks,
and applies it only when approved. Built for Fly.io Hack-mas 2026.

**Current stage:** the interface and the contracts between all parts are ready; the services behind them
are not. Tasks and bakery orders can be previewed in a new view, compared with a safer version, kept until
reload, or cancelled, in English and Arabic. The data is synthetic. The agent is a labelled sample that
answers a few fixed requests with prepared results, and voice can be recorded but not transcribed. There is
no AI, simulation engine, saved view, database, authentication or partner integration yet.

## Setup

Requires Node.js 24 (24.14 or later; see `.nvmrc`) and npm 11.

```sh
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git
cd MySide-AI-Hackmas
npm ci
npm run dev
```

Open <http://127.0.0.1:5173> and choose "Open the workspace". Tasks and Orders should both list records; Orders come from the API. Vite forwards `/api` to the API on port 3000.

Defaults work without configuration. To change them, copy `.env.example` to `.env`.

To run the production build, with the API serving the web app on one port:

```sh
npm run build
npm start          # http://127.0.0.1:3000
```

## Commands

Run these from the repository root.

| Command             | Purpose                                                   |
| ------------------- | --------------------------------------------------------- |
| `npm run dev`       | Contracts, API and web in watch mode                      |
| `npm run build`     | Build all workspaces                                      |
| `npm run check`     | Formatting, lint, types, tests and build; run before a PR |
| `npm test`          | Unit and API tests                                        |
| `npm run test:e2e`  | Browser tests against the dev proxy and production build  |
| `npm run lint`      | ESLint                                                    |
| `npm run typecheck` | TypeScript                                                |
| `npm run format`    | Apply Prettier                                            |

Before the first `test:e2e`, install its browser: `npx playwright install --only-shell chromium`.

If you run a script in a single workspace (`-w @myside/web`), run `npm run build:contracts` first.
The root commands do this for you.

## API

| Method | Path          | Response                                          |
| ------ | ------------- | ------------------------------------------------- |
| GET    | `/api/health` | `{"status":"ok"}`                                 |
| GET    | `/api/orders` | Demo clock, orders, version and total (synthetic) |

Errors use `{"error":{"code","message"}}`. The endpoints still to be built are in [contracts](docs/contracts.md).

## Documentation

- [Integration plan: what exists, where, and the merge order](docs/INTEGRATION.md)
- [Product and acceptance scenarios](docs/product.md)
- [Architecture](docs/architecture.md)
- [Contracts: status, rules and examples](docs/contracts.md)
- [Team ownership and workflow](docs/team-workflow.md)
- Web and workspace: [tasks](docs/web/tasks.md), [progress](docs/web/progress.md), [design system](docs/web/design-system.md)
- AI and simulation: [tasks](docs/ai/tasks.md), [progress](docs/ai/progress.md)
- API and integrations: [tasks](docs/api/tasks.md), [progress](docs/api/progress.md)
- [Instructions for coding agents](AGENTS.md)
