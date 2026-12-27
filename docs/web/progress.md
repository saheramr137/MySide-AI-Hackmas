# Web and workspace progress

**Next:** get PR #8 (API: storage, sessions and services) accepted, changed or replaced by its owner. The web work
is finished on top of it, in this order: PR #9 (real services), PR #11 (preferences and settings), PR #16 (sign-in and
shared updates). PR #7 is closed, because PR #14 put the AI area's own version on `main`. PR #8 cannot pass the browser
tests alone, since its API needs the sign-in from PR #9, so the two must reach `main` together. Until then, `main` keeps
the sample agent.

| Task      | Status      | Branch                                                                                   |
| --------- | ----------- | ---------------------------------------------------------------------------------------- |
| MS-00     | Verified    | `main`                                                                                   |
| MS-D01-01 | Verified    | `main`                                                                                   |
| MS-D01-02 | Verified    | `main`                                                                                   |
| MS-D01-03 | Blocked     | `main`: interface done; needs the real agent and transcription                           |
| MS-D01-04 | In progress | PR #9; preferences and settings are stacked on it                                        |
| MS-D01-05 | Blocked     | `main`: independent parts; PR #9: sign-in and sessions; settings need stored preferences |
| MS-D01-06 | In progress | PR #9: end-to-end tests and demonstration steps                                          |

## MS-D01-05 — Public landing page and shared identity

Done 2026-12-27 on `main`. The page at `/` introduces MySide, shows one set of records in three views, walks through
the full-trays risk with the real renderer, and states a proposed pilot price. Its examples are fixtures and are
labelled. The workspace has the same new tokens, with its layout and behavior unchanged. Pages now load separately.

Browser tests cover the page in both languages and themes with axe, 320 px width, the view choice, the risk steps
and reduced motion. Not included: sign-up, because no sign-up flow is agreed.

The living background and the "One source. Every way of working." story followed on 2026-12-27, with no new dependency.
Measured on the production build, on one Windows 11 machine:

| Measure                                   | Desktop  | Mobile, simulated by Lighthouse          |
| ----------------------------------------- | -------- | ---------------------------------------- |
| Lighthouse performance, accessibility     | 100, 100 | **86**, 100. With gzip in front: 99, 100 |
| LCP                                       | 0.3 s    | **3.3 s**. With gzip in front: 1.8 s     |
| CLS                                       | 0.001    | 0.019                                    |
| Frames per second, still and scrolling    | 60, 60   | 60, 55 with a 4 times slower CPU         |
| Slowest interaction tried (not field INP) | 40 ms    | 96 ms with a 4 times slower CPU          |

The mobile target is not met, because the server sends files uncompressed. That is requested from the API area on PR #8.

## MS-D01-05 — Final design polish

Done 2026-12-27 on `main`. No feature, contract or dependency was added.

- **Landing page:** coins no longer touch the captions, in any arrangement or language; captions appear after the coins have
  landed; the threads stay clear of text and controls; headings are smaller and sized per script.
- **Workspace:** a calmer type scale, still light on the canvas, page and brief, a raised current item in the rail, units
  with depth on trays and the pickup line, and one pass of light when a proposal arrives. Phone controls are at least 44 px.
- **Checked by script** on the landing, orders, tasks, risk and question screens at 320, 375, 390, 430, 768, 1024, 1280, 1440,
  1920, 2560 and 3840 px, in English and light and in Arabic and dark: no sideways scrolling, clipped or overlapping text,
  or small touch targets.

What other areas still have to provide is listed under [open dependencies](../INTEGRATION.md#open-dependencies).

## MS-00 — Contract baseline and design refinement

Done 2026-12-27, before parallel development, on the project owner's instruction.

| Part                                 | Evidence                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| Contracts for every planned exchange | 49 contract tests: each example parses, and unsafe or contradictory payloads are rejected |
| Unsafe views cannot be kept          | Unit tests for each risk, and a browser test of the full-trays request                    |
| Interface built on the contracts     | The sample agent answers with contract payloads, parsed as a real response would be       |
| Boundaries and design rules in lint  | Checked with a deliberately wrong file: every violation was reported                      |
| Design refinement                    | Reviewed at 1440, 1280 and 390 px, across both themes and languages                       |

This replaced "Keep with 2 hidden" for urgent work: that button used to approve the unsafe view.

## MS-D01-03 — Agent panel, voice and approval

The interface is implemented and tested against a sample agent (2026-12-27). **There is no real agent or
transcription yet, so this task is not complete.**

| Part                        | Evidence                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| Conversation                | Unit tests: proposal, question, impossible request, unreachable agent with retry, stop    |
| Recording                   | Browser test with a simulated microphone. Unit tests confirm it is released on every exit |
| Transcript editing          | Unit test with a fake transcription service                                               |
| Failures                    | Unit tests: denied, missing, unsupported, failed, not connected. Typing works after each  |
| Proposal, risk, alternative | Browser test: full trays shows 12 of 14 and the 2 hidden; the alternative shows 14        |
| Approve, choose, cancel     | Browser tests. Cancelling leaves `GET /api/orders` unchanged                              |

The sample's numbers are the contract fixtures, written by hand from the scenarios. Nothing is allocated or
simulated.

Not tested: a physical microphone, and browsers other than Chromium.

The approved refinements followed on 2026-12-27: coverage in words ("12 of 14 visible — 2 hidden"), a clearer
safer rule, stronger unit colors (at least 5.4:1 for text on them) and semantic text (at least 7:1), and records
that ease in and out between versions. They change the presentation only.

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

Verified 2026-12-27.

| Criterion                             | Evidence                                                                               |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| One renderer, separate adapters (A11) | Unit and browser tests with tasks, orders and trays. Lint keeps domains out            |
| ViewSpec mapping                      | Unit tests for each source, both visibility rules and both languages                   |
| Validation and a fixed registry       | Eight kinds of invalid plan; the registry must match the contract's layouts to compile |
| Contained fallback (A12)              | Unknown components, unknown fields and a component that crashes                        |
| No generated markup or code executed  | Markup in data appears as text, and extra configuration properties are refused         |

Temporary parts, not finished functionality:

- `features/agent/sample` answers a few fixed requests. MS-D01-03 replaces it.
- `features/workspace/kept-views.tsx` remembers views until reload. MS-D01-04 replaces it.
- Tasks come from a fixture. Orders come from the API, which still serves a fixture.

## MS-D01-01 — Design system, app shell and first task view

Verified 2026-12-27 on Windows 11 (Node.js 24.14.1).

| Criterion                                | Evidence                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| Design decisions made, both themes       | [Design system](design-system.md). Text contrast measured at 5.9:1 or higher |
| Workspace, desktop panel, phone sheet    | Browser test at 320 px; screens reviewed at 1280 and 360 px in both themes   |
| Table to urgent-first cards, then cancel | Browser test: the original order and all three tasks return                  |
| Temporary local configuration            | Since replaced by ViewSpec                                                   |
| Keyboard, focus and 320 px               | Browser tests, including no sideways scrolling                               |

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
