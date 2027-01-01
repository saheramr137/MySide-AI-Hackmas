# MySide AI

**Same data. Different worlds.** MySide AI is a personal and team AI workspace that adapts to people's own data,
responsibilities and workflows, in any kind of work. Bring a table and ask about it, by voice or text: answers are
calculated from the records. In a team, each person describes how they want to work; MySide proposes a view,
rehearses it against the shared data, explains the risks, and applies it only when approved. Built for Fly.io Hack-mas 2026.

**Current stage:** complete, and tested locally and in CI. People sign in, describe a view by voice or text in English or Arabic,
compare the calculated result with a safer version, and keep or cancel it. The agent uses Gemini, speech uses Deepgram and sign-in uses
WorkOS. Owners can bring in orders from Box and send a report back.
What a person confirms is remembered for them alone. A new personal account starts empty; the demonstration has made-up records, and says so. It runs on a
private Sprite. Some checks still need a person: see [what is left](docs/INTEGRATION.md#what-is-left).

Without any account or key the app still runs on your own machine, with demo accounts and an agent that understands set phrases.

To show it, follow the [demonstration steps](docs/demo.md).

## Setup

Requires Node.js 24 (24.14 or later; see `.nvmrc`) and npm 11.

```sh
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git
cd MySide-AI-Hackmas
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>, choose "Open the workspace", then an account. Vite forwards `/api` to the API on port 3000.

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

Everything except health and sign-in needs a session. Errors use `{"error":{"code","message"}}`. Every
endpoint and its status is in [contracts](docs/contracts.md).

## Documentation

- [Integration plan: what exists, where, and the merge order](docs/INTEGRATION.md)
- [Product and acceptance scenarios](docs/product.md)
- [Demonstration steps](docs/demo.md)
- [Contest submission checklist](docs/submission.md)
- [Architecture](docs/architecture.md)
- [Contracts: status, rules and examples](docs/contracts.md)
- [Team ownership and workflow](docs/team-workflow.md)
- Web and workspace: [tasks](docs/web/tasks.md), [progress](docs/web/progress.md), [design system](docs/web/design-system.md)
- AI and simulation: [tasks](docs/ai/tasks.md), [progress](docs/ai/progress.md)
- API and integrations: [tasks](docs/api/tasks.md), [progress](docs/api/progress.md)
- [Instructions for coding agents](AGENTS.md)
