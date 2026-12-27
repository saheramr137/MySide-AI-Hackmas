# Web and workspace tasks

Status and next task: [progress](progress.md). Scenario IDs: [product](../product.md#acceptance-scenarios).

A box is checked only when the criterion has been demonstrated in the product itself. A task is complete
only when all of its boxes are checked. Work shown only with a fixture or a stand-in stays open.

## MS-D01-01 — Design system, app shell and first task view

Depends on: MS-00.

- [x] The decisions in the [design system](design-system.md) are made, and tokens cover light and dark.
- [x] The app shell has a workspace area and a place for the agent: a panel on desktop, a sheet on mobile.
- [x] The generic task fixture renders as a table and as cards. Switching to cards with urgent first, then
      cancelling, restores the original table and all three tasks (task part of A11).
- [x] The view configuration is local and marked temporary. It does not pre-empt ViewSpec.
- [x] Keyboard use, visible focus and 320 px width are checked.

## MS-D01-02 — Dynamic renderer and domain adapters

Depends on: MS-D01-01.

- [x] One renderer displays tasks and bakery orders through separate adapters, with no bakery logic in it (A11).
- [x] Configuration is validated before rendering. Components come from a fixed registry.
- [x] An unknown component or invalid configuration shows a contained fallback and the rest stays usable (A12).
- [x] No generated markup or code is ever executed.
- [x] ViewSpec is mapped to a render plan, with tests for each source and visibility rule.

## MS-D01-03 — Agent panel, voice and approval

Depends on: MS-D01-02. Needs MS-D02-03 (proposals), MS-D02-04 (interpretation) and MS-D03-04 (endpoints)
to finish.

- [x] A request can be typed or recorded, and a transcript can be edited before sending.
- [x] Microphone denial, an unsupported browser and a failed transcription all leave typing usable (A12).
- [x] The interface can show current against proposed, hidden records and a safer alternative.
- [x] Approve, choose the alternative and cancel all work. Cancelling restores the previous view.
- [x] A view with a blocking risk cannot be approved.
- [ ] A recording is transcribed by the real endpoint, in English and Egyptian Arabic.
- [ ] Proposals, risks and alternatives come from the real agent (A4, A5, A6). They are calculated from
      live records and the sample is deleted, but a fixed phrase list stands in for the model.

## MS-D01-04 — Workspace APIs and integration

Depends on: MS-D01-03, MS-D03-01, MS-D03-02. Preferences are stored in SQLite by the API
area ([decision](../architecture.md#decisions)).

- [ ] `GET /api/me`, `GET /api/view`, and `GET` and `PATCH /api/preferences` use the shared contracts and
      the API area's session and storage services.
- [x] `GET /api/view` assesses the saved view again, and the workspace shows a risk that has appeared since.
- [ ] One user cannot read or change another's view or preferences, with tests (A8, A14).
      Done for views. Done for preferences in PR #21, with the store of PR #20; neither is merged.
- [x] A stale version is rejected, and the interface offers a way to recover (A10).
- [x] The web app uses real endpoints; fixtures remain only in tests.

## MS-D01-05 — Settings, Arabic, themes and resilience

Depends on: MS-D01-04. Independent parts are done early; each later screen must keep them passing.

- [x] Sign-in state, an expired session and sign-out are handled.
- [ ] Personal settings show and change confirmed preferences. Works with the store of PR #20, not merged.
- [ ] English and Arabic, light and dark, desktop and mobile all work, including mirrored layout (A13).
      Works on every current screen; stays open until the remaining screens exist.
- [ ] Automated accessibility checks and a manual keyboard pass find no serious issues. Automated checks
      and a scripted keyboard pass find nothing on current screens; a person's pass is still to do.
- [x] Each data view handles loading, empty, failed and offline states (A12).

## MS-D01-06 — Integration verification and handoff

Depends on: MS-D01-05, MS-D02-06, MS-D03-05.

- [x] End-to-end tests cover the owner and baker demonstration and the generic task view.
- [x] A1–A14 each have recorded evidence, or a named gap.
- [ ] CI passes, documentation matches the product, and the demonstration steps are written down.
