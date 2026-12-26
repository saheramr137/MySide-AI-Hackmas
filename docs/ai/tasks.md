# AI and simulation tasks

Initial roadmap prepared in MS-00. This area may reorder or refine it; design choices here are not
final. Status and next task: [progress](progress.md). Scenario IDs: [product](../product.md#acceptance-scenarios).

## MS-D02-01 — ViewSpec schema

Depends on: MS-00. **Blocks MS-D01-02 and MS-D03-03, so do this first.**

- A Zod ViewSpec in `packages/contracts` can describe the task and bakery views, including table and
  card layouts, sorting, visibility rules and exceptions.
- It is data only: no field can carry markup, code or free-form expressions.
- Tests cover valid examples and rejection of unknown components, unknown fields and unsafe values.
- The Web and API areas agree, and its status becomes approved in [contracts](../contracts.md).

## MS-D02-02 — Allocation

Depends on: MS-00. Does not need ViewSpec or a model.

- A pure, deterministic function allocates open quantities to trays, earliest pickup first.
- Capacity six gives six, six and two; capacity five gives five, five and four (A1, A7).
- It reports each order's share of each tray, as A2 requires.
- Tie-breaking, invalid capacity and empty input are defined and tested.

## MS-D02-03 — Simulation, risks and alternatives

Depends on: MS-D02-01, MS-D02-02.

- A proposed view is simulated without changing its input (A6).
- Full trays only shows twelve and hides two, reported as a risk (A4).
- The thirty-minute exception is offered as a safer alternative and shows all fourteen (A5).
- Proposal, risk and alternative contracts are agreed with the Web and API areas.

## MS-D02-04 — AI interpretation

Depends on: MS-D02-03. Needs a team decision on the model provider.

- English and Arabic requests become a validated ViewSpec or a clear request for clarification.
- Invalid model output is rejected or retried within a limit, and never reaches the renderer.
- Model input contains only authorized fields, with a test that financial data is absent (A9).
- Tests run without network access. Live checks are separate and optional.

## MS-D02-05 — Preferences

Depends on: MS-D02-04, MS-D03-02. Needs a team decision on the Pinecone adapter and preference storage.

- A preference such as oven capacity is proposed, and kept only after the user confirms it.
- Retrieval is always limited to the current user, with a cross-user test (A14).
- If retrieval fails, interpretation still works without preferences.

## MS-D02-06 — AI evaluation and handoff

Depends on: MS-D02-05.

- A small set of English, Arabic, ambiguous and hostile requests is recorded with expected results.
- Results, known limits and costs are documented for the demonstration.
