# Web and workspace progress

**Next:** connect real services as they arrive. The first is ViewSpec (MS-D02-01), which completes
MS-D01-02. Then implement `AgentPort` with the real endpoints, which completes MS-D01-03.

| Task      | Status   | Branch                                                             |
| --------- | -------- | ------------------------------------------------------------------ |
| MS-00     | Verified | `main`                                                             |
| MS-D01-01 | Verified | `main`                                                             |
| MS-D01-02 | Blocked  | `main`: waiting for ViewSpec (AI area)                             |
| MS-D01-03 | Blocked  | `main`: interface done; needs the real agent and transcription     |
| MS-D01-04 | Planned  |                                                                    |
| MS-D01-05 | Blocked  | `main`: independent parts done; the rest needs sign-in and storage |
| MS-D01-06 | Planned  |                                                                    |

## MS-D01-03 — Agent panel, voice and approval

The interface is implemented and tested against a sample agent (2026-12-27). **There is no real agent or
transcription yet, so this task is not complete.**

| Part                        | Evidence                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| Recording                   | Browser test with a simulated microphone. Unit tests confirm it is released on every exit |
| Transcript editing          | Unit test with a fake transcription service                                               |
| Failures                    | Unit tests: denied, missing, unsupported, failed, not connected. Typing works after each  |
| Proposal, risk, alternative | Browser test: full trays shows 12 of 14 and names the 2 hidden; the alternative shows 14  |
| Approve, choose, cancel     | Browser tests. Cancelling leaves `GET /api/orders` unchanged                              |
| Hidden records stay visible | Browser test: a kept view keeps stating how much it shows                                 |

To connect the real agent, implement `features/agent/agent-port.ts`, use it in the two pages, and delete
`features/agent/sample` and the `sample` messages. The tray numbers there are written out by hand from
scenario A1; nothing is allocated or simulated.

Not tested: a physical microphone, and browsers other than Chromium.

## MS-D01-05 — Settings, Arabic, themes and resilience

Only the parts that need no other area are done (2026-12-27).

| Criterion                                   | State                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| Languages, themes, desktop and mobile (A13) | Demonstrated for the current screens, including mirrored layout and Arabic digits       |
| Automated accessibility checks              | axe finds no problems in the table, preview and sheet, in both languages and themes     |
| Loading, empty and failed states (A12)      | Demonstrated for orders. Offline is treated as a failed request                         |
| Sign-in, sessions and personal settings     | Planned; needs MS-D03-02 and MS-D01-04                                                  |
| Manual accessibility pass                   | Planned. Keyboard flow is covered by a browser test, but no screen reader has been used |

A fluent Arabic reader should review the wording in `apps/web/src/i18n/ar.ts`.

## MS-D01-02 — Dynamic renderer and domain adapters

Everything that does not depend on ViewSpec is implemented and tested (2026-12-27).

| Criterion                             | State                                                                                        |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| One renderer, separate adapters (A11) | Demonstrated by unit and browser tests with tasks and with orders from `/api/orders`         |
| Validation and a fixed registry       | Demonstrated for the internal render plan, with eight kinds of invalid input                 |
| Contained fallback (A12)              | Demonstrated for unknown components, unknown fields and a component that crashes             |
| No generated markup or code executed  | Demonstrated: markup in data appears as text, and extra configuration properties are refused |
| ViewSpec mapping                      | **Blocked** by MS-D02-01                                                                     |

Temporary parts, not finished functionality:

- `features/agent/sample` answers a few fixed requests. MS-D01-03 replaces it.
- `features/workspace/kept-views.tsx` remembers views until reload. MS-D01-04 replaces it.
- Tasks come from a fixture. Orders come from the API, which still serves a fixture.

## MS-D01-01 — Design system, app shell and first task view

Verified 2026-12-27 on Windows 11 (Node.js 24.14.1).

| Criterion                                | Evidence                                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| Design decisions made, both themes       | [Design system](design-system.md). Text contrast measured at 5.9:1 or higher       |
| Workspace, desktop panel, phone sheet    | Browser test at 320 px; screens reviewed at 1280 and 360 px in both themes         |
| Table to urgent-first cards, then cancel | Browser test: the original order and all three tasks return                        |
| Temporary local configuration            | `features/workspace/local-view.ts`, marked temporary; no shared contract was added |
| Keyboard, focus and 320 px               | Browser tests, including no sideways scrolling                                     |

A kept view lasts only until reload.

## MS-00 — Engineering foundation

Verified 2026-12-27 on Windows 11 (Node.js 24.14.1), and on Linux in the `node:24-bookworm` Docker
image from a clean copy using `npm ci`.

| Check                                              | Windows | Linux  |
| -------------------------------------------------- | ------- | ------ |
| Formatting, lint, type checking                    | Passed  | Passed |
| Tests: contracts 7, API 12, web 5                  | Passed  | Passed |
| Production build                                   | Passed  | Passed |
| Browser smoke test: dev proxy and production build | Passed  | Passed |

Hosted CI also passed on this repository's first commit (`5708d05`).

This repository starts from a snapshot of the completed foundation. The earlier history and its
contributor record are kept in a private archive.

Open points:

- The team should review [unresolved ownership](../team-workflow.md#unresolved-ownership).

## Decisions

Architecture decisions are in [architecture](../architecture.md#decisions).
