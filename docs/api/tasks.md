# API and integrations tasks

Initial roadmap prepared in MS-00. This area may reorder or refine it; design choices here are not
final. Status and next task: [progress](progress.md). Scenario IDs: [product](../product.md#acceptance-scenarios).

## MS-D03-01 — Requirements check, database and order service

Depends on: MS-00.

- Current contest rules and the Sprites, Deepgram, WorkOS, Pinecone and Box requirements are read from
  official sources and recorded with links. This includes how Sprites, persistent SQLite and one
  application deployment fit together.
- SQLite schema and repeatable seed data hold the example records. Tests use a separate database.
- `GET /api/orders` reads the database through a shared order service and keeps its current response.
- `recordsVersion` increases in the same transaction as any order change.

## MS-D03-02 — Authentication and permissions

Depends on: MS-D03-01.

- WorkOS AuthKit sign-in and server-side sessions work, with a safe approach for local development and tests.
- Every endpoint except health requires a session.
- The permissions of the owner and the team operator are enforced on the server. An operator never receives financial data (A9).
- Services for the current user, view storage and preference storage are ready for the Web area.

## MS-D03-03 — Batch completion and view changes

Depends on: MS-D03-02, MS-D02-02. Applying a view also needs MS-D02-03. Rules: [contracts](../contracts.md#rules).

- `POST /api/trays/complete` is atomic: the first batch makes Sarah 4/4 and John 2/10 (A2).
- Repeating an action ID, including at the same time, changes nothing further (A3).
- `POST /api/view/apply` saves only the current user's view (A8), from a stored preview, and refuses one
  that `canApply` rejects.
- Both reject a stale version without partial changes (A10).

## MS-D03-04 — Agent endpoints

Depends on: MS-D03-02. Preview also needs MS-D02-03 and, for real requests, MS-D02-04.

- `POST /api/agent/transcribe` uses Deepgram for English and Egyptian Arabic, with size, type and time limits.
- `POST /api/agent/preview` returns the AI area's proposal as a parsed `PreviewResponse`, stores it for
  the current person, and never changes live data (A6).
- Provider failures return safe errors, and provider keys never reach the browser or logs.

## MS-D03-05 — Sprites and deployment

Depends on: MS-D03-03, MS-D03-04. Needs a team decision on Box import and report export.

- Rehearsal runs in Fly.io Sprites as the verified contest rules require.
- One deployment serves the web app and API, and data survives a restart.
- Secrets are set on the platform, and the owner approves any paid resource first.

## MS-D03-07 — Datasets

Depends on: MS-D03-02. Questions also need MS-D02-07. Details: [datasets](datasets.md).

- Datasets have versions that never change, and a policy that the server applies on every request.
- A CSV file is stored only after its owner has checked its columns, and every column is private by default.
- `POST /api/datasets/query` takes words and IDs only. Conversations, plans and choices stay on the server.
- People see results, their calculation and what is missing in English and Arabic, and no answer that the engine did not give.

## MS-D03-06 — Operational verification

Depends on: MS-D03-05.

- Authorization, retry, concurrency and restart tests pass, with results recorded.
- Each integration is described as working, partial or absent, with evidence.
- Demonstration reset and recovery steps are documented.
