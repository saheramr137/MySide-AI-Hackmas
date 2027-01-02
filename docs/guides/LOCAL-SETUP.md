# Local setup

From a fresh clone to a running app, without an account, a key or a paid service.

**In this guide:** [What you need](#what-you-need) · [Start](#start) · [Two ways to run it](#two-ways-to-run-it) · [Without any key](#without-any-key) · [Real providers](#real-providers) · [The database](#the-database) · [Tests](#tests) · [Problems](#problems)

## What you need

|         | Version                                                      | Check            |
| ------- | ------------------------------------------------------------ | ---------------- |
| Node.js | 24.14 or later, below 25. [`.nvmrc`](../../.nvmrc) says `24` | `node --version` |
| npm     | 11 or later. It comes with Node.js 24                        | `npm --version`  |
| Git     | Any recent version                                           | `git --version`  |

There is nothing else to install: the database is part of Node.js. Windows, macOS and Linux work.

## Start

The same in PowerShell and in a shell:

```sh
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git
cd MySide-AI-Hackmas
npm ci
npm run dev
```

Open <http://127.0.0.1:5173> and choose **Open the workspace**, then an account:

| Account  | Role          | Can                                                      |
| -------- | ------------- | -------------------------------------------------------- |
| **Mona** | Owner         | See everything, import tables, reset the example records |
| **Omar** | Team operator | See orders and tasks, and complete batches               |

These two accounts have no password. They exist only on your machine, and never with `NODE_ENV=production`.

## Two ways to run it

|         | Development                                              | Production build                  |
| ------- | -------------------------------------------------------- | --------------------------------- |
| Command | `npm run dev`                                            | `npm run build`, then `npm start` |
| Open    | <http://127.0.0.1:5173>                                  | <http://127.0.0.1:3000>           |
| API     | <http://127.0.0.1:3000/api>. Vite passes `/api` on to it | The same address                  |
| Changes | Shown at once                                            | After the next build              |

Stop either with `Ctrl+C`. Is it running? <http://127.0.0.1:3000/api/health> answers `{"status":"ok"}`.

### The guest demo

It is off unless you say how many can be open at once.

macOS and Linux:

```sh
npm run build
VISITOR_DEMOS=5 npm start
```

Windows PowerShell:

```powershell
npm run build
$env:VISITOR_DEMOS = "5"
npm start
```

Open <http://127.0.0.1:3000> and choose **Try the live demo**. In PowerShell the variable holds until you close the window or run `Remove-Item Env:VISITOR_DEMOS`.

## Without any key

The app starts with made-up records and says **No AI model here**. This is enough to evaluate most of it:

| Works                                                            | Needs a model                             |
| ---------------------------------------------------------------- | ----------------------------------------- |
| Suggested questions, charts, tables and how they were calculated | Other questions in your own words         |
| Goals, limits, comparisons, the six views and “What I remember”  | Requests for views beyond the set phrases |
| Ready-made views, previews, risks and safer versions             |                                           |
| Set phrases, in English and Arabic                               |                                           |
| Importing CSV files, kept views, completing batches              |                                           |

Speaking needs Deepgram. Typing always works.

**Set phrases to try:** `Only show full batches` · `My capacity is five at a time` · `Show the biggest orders first, as cards` · and in Tasks, `Show my tasks as cards, urgent ones first`.

## Real providers

Each one is optional. Copy the example file and fill in only what you need. Git ignores `.env`.

macOS and Linux:

```sh
cp .env.example .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Restart the app after a change. [`.env.example`](../../.env.example) explains every variable.

| For      | On your machine                                                                                     | Notes                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Gemini   | `GEMINI_API_KEY=your-own-key`                                                                       | `GEMINI_MODEL` is optional. The defaults stay below the free tier: 450 calls a day, 14 a minute |
| Deepgram | `DEEPGRAM_API_KEY=your-own-key`                                                                     | Turns speech into text                                                                          |
| WorkOS   | `APP_URL`, `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `WORKOS_ORGANIZATION_ID` | All five or none. Replaces the two local accounts                                               |
| Pinecone | `PINECONE_INDEX`, `PINECONE_API_KEY`                                                                | Only for people who allow it. Everything works without                                          |
| Box      | Not on your machine                                                                                 | Only through a Sprites Connector, and only with WorkOS                                          |

A provider can charge for what you use. Never commit a key, and never give a secret a name that begins with `VITE_`.

### Your machine and the Sprite

|                       | Your machine                         | The Fly.io Sprite                                                                                  |
| --------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Gemini, Deepgram, Box | Your own key in `.env`. No Box       | **Sprites Connectors.** The app has an address of the gateway, and the gateway adds the credential |
| Variables             | `GEMINI_API_KEY`, `DEEPGRAM_API_KEY` | `GOOGLE_GEMINI_BASE_URL`, `DEEPGRAM_CONNECTOR_URL`, `BOX_CONNECTOR_URL` and others                 |
| Sign-in               | Two local accounts, or WorkOS        | WorkOS, with its SDK                                                                               |
| Address               | `127.0.0.1`                          | `HOST=0.0.0.0` behind the address of the Sprite                                                    |

The code is the same. [Deployment](../api/deployment.md) has the steps.

## The database

- SQLite, in `apps/api/data/myside.db`. It is created, upgraded and filled with made-up records when the app starts. Another place: `DATABASE_PATH`.
- **Reset the example records:** stop the app, then

  ```sh
  npm run build
  npm run reset -w @myside/api
  ```

- **Begin from nothing:** stop the app and delete the directory `apps/api/data`. This also deletes what you have imported there.

## Tests

| Command                                               | What it runs                                                                                 |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run check`                                       | Formatting, lint, types, all unit and API tests, and the build. Run it before a pull request |
| `npm test`                                            | Contract, API and web tests                                                                  |
| `npm run test:e2e`                                    | Browser tests, against the development server and the production build                       |
| `npm run lint`, `npm run typecheck`, `npm run format` | One check alone. `format` also corrects                                                      |

**None of them needs a key or calls a provider.** The browser tests need their browser once:

```sh
npx playwright install --only-shell chromium
```

They take 10 to 20 minutes. One file is faster:

```sh
npm run build
npm run test:e2e -w @myside/web -- visitor-demo
```

Commands such as `npm run agent:live -w @myside/api` send real requests to Gemini and use your quota. Nothing else runs them.

## Problems

| What you see                                            | Why, and what helps                                                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `EBADENGINE`, or an error about `node:sqlite`           | Another version of Node.js. Install 24.14 or later, or run `nvm install` and `nvm use`                 |
| `EADDRINUSE` on port 3000 or 5173                       | Another program uses the port. Stop it, or set `PORT` in `.env` for the API                            |
| `Cannot find module '@myside/contracts'`                | The shared package is not built. Run `npm run build:contracts`. The commands in the root do it for you |
| The page opens, and says that it can't reach the server | The API has stopped. Read the lines that begin with `[api]`                                            |
| **No AI model here**                                    | No `GEMINI_API_KEY`. This is fine, or add one and restart                                              |
| `Invalid environment variables: …`                      | The names after it are incomplete or wrong in `.env`. Empty is allowed for everything                  |
| No **Try the live demo** on the page                    | `VISITOR_DEMOS` is not set for this start                                                              |
| Browser tests say that the executable doesn't exist     | Install the browser, as above                                                                          |
| PowerShell refuses to run `npm`                         | Use `npm.cmd`, or allow local scripts: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`           |

## Find your way around

```text
apps/web            React app: pages, components, both languages
apps/api            API, agent and engine; also serves the built web app
packages/contracts  schemas and types that both sides share
docs                this guide, architecture, contracts and the plans of the team
```

Read the [architecture](../architecture.md) before you add something, and the [team workflow](../team-workflow.md) before you open a pull request.

The pictures of the README are drawn by [`docs/assets/source`](../assets/source): `render.mjs` takes the frames, and `encode.py` (Python with Pillow) makes the GIF.

---

[Back to the README](../../README.md) · [User guide](USER-GUIDE.md)
