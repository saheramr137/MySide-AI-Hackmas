# Web and workspace progress

**Next:** the ViewSpec mapping that completes MS-D01-02, once MS-D02-01 is approved. Nothing else in the
web area can be finished before then: MS-D01-03 needs the transcription and proposal contracts, and
MS-D01-04 needs sessions and storage.

| Task      | Status      | Branch                                 |
| --------- | ----------- | -------------------------------------- |
| MS-00     | Verified    | `main`                                 |
| MS-D01-01 | Verified    | `main`                                 |
| MS-D01-02 | Blocked     | `main`: waiting for ViewSpec (AI area) |
| MS-D01-03 | Planned     |                                        |
| MS-D01-04 | Planned     |                                        |
| MS-D01-05 | In progress | `main`: the independent parts are done |
| MS-D01-06 | Planned     |                                        |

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

- `features/agent` offers one fixed suggestion. MS-D01-03 replaces it.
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
