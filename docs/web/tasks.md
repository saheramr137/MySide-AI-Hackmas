# Web and workspace tasks

Status and next task: [progress](progress.md). Scenario IDs: [product](../product.md#acceptance-scenarios).

## MS-D01-01 — Design system, app shell and first task view

Depends on: MS-00. Implemented; evidence is in [progress](progress.md).

- The decisions listed in the [design direction](design-system.md) are made, and tokens cover light and dark.
- The app shell has a workspace area and a place for the agent: a panel on desktop, a sheet on mobile.
- The generic task fixture renders as a table and as cards. Switching between them with urgent first,
  then cancelling, restores the original table and all three tasks (task part of A11).
- The view configuration is local and marked temporary. It does not pre-empt ViewSpec.
- Keyboard use, visible focus and 320 px width are checked.

## MS-D01-02 — Dynamic renderer and domain adapters

Depends on: MS-D01-01. Needs MS-D02-01 (ViewSpec) to finish. Everything except the ViewSpec mapping is
implemented; see [progress](progress.md).

- One renderer displays tasks and bakery orders through separate adapters, with no bakery logic in it (A11).
- Configuration is validated before rendering. Components come from a fixed registry.
- An unknown component or invalid configuration shows a contained fallback and the rest stays usable (A12).
- No generated markup or code is ever executed.
- An approved ViewSpec is mapped to a render plan, with tests for each ViewSpec feature the web app supports.

## MS-D01-03 — Agent panel, voice and approval

Depends on: MS-D01-02. Integration needs MS-D02-03 and MS-D03-04; build against contract-valid fixtures until then.

- A request can be typed or recorded, and the transcript can be edited before sending.
- Microphone denial, an unsupported browser and a failed transcription all leave typing usable (A12).
- The proposal shows current against proposed, hidden records, risks and the safer alternative (A4, A5).
- Approve, choose the alternative and cancel all work. Cancelling restores the previous view (A6).

## MS-D01-04 — Workspace APIs and integration

Depends on: MS-D01-03, MS-D03-01, MS-D03-02. Needs a team decision on where preferences are stored.

- `GET /api/me`, `GET /api/view`, and `GET` and `PATCH /api/preferences` use approved contracts and
  the API area's session and storage services.
- One user cannot read or change another's view or preferences, with tests (A8, A14).
- A stale version is rejected, and the interface offers a way to recover (A10).
- The web app uses real endpoints; fixtures remain only in tests.

## MS-D01-05 — Settings, Arabic, themes and resilience

Depends on: MS-D01-04. Arabic, themes and accessibility checks were done early because they are independent;
each later screen must keep them passing.

- Sign-in state, an expired session and sign-out are handled.
- Personal settings show and change confirmed preferences.
- English and Arabic, light and dark, desktop and mobile all work, including mirrored layout (A13).
- Automated accessibility checks and a manual keyboard pass find no serious issues.
- Each data view handles loading, empty, failed and offline states (A12).

## MS-D01-06 — Integration verification and handoff

Depends on: MS-D01-05, MS-D02-06, MS-D03-05.

- End-to-end tests cover the owner and baker demonstration and the generic task view.
- A1–A14 each have recorded evidence, or a named gap.
- CI passes, documentation matches the product, and the demonstration steps are written down.
