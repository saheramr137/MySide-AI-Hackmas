# AI and simulation tasks

Initial roadmap prepared in MS-00. This area may reorder or refine it; design choices here are not
final. Status and next task: [progress](progress.md). Scenario IDs: [product](../product.md#acceptance-scenarios).

Schemas and hand-written expected results already exist: see [contracts](../contracts.md) and
`packages/contracts/src/fixtures/previews.ts`. The code belongs in `apps/api/src/modules/`, as pure
functions that no route or provider is needed to test.

## MS-D02-01 — Confirm ViewSpec

Depends on: MS-00. Blocks nothing: the baseline is already in use.

- Every request in the demonstration can be expressed as a `ViewSpec`, or the gap is proposed as a change.
- A provider's structured output can be produced from the schema. Rules that JSON Schema cannot express,
  such as repeated fields, are checked after parsing.
- Its status becomes approved in [contracts](../contracts.md).

## MS-D02-02 — Allocation

Depends on: MS-00. **Start here.** Does not need a model, database or session.

- `modules/trays/allocate.ts`: a pure, deterministic function from open orders and a capacity to `Tray[]`,
  earliest deadline first.
- Capacity six gives six, six and two; capacity five gives five, five and four. The result equals the
  `traysOfSix` and `traysOfFive` fixtures (A1, A7).
- It reports each order's share of each batch, as A2 requires.
- Tie-breaking, partly completed orders, invalid capacity and empty input are defined and tested.

## MS-D02-03 — Simulation, risks and alternatives

Depends on: MS-D02-02.

- `assess(viewSpec, records, clock, confirmedCapacity)` returns an `AssessedView` without changing its
  input (A6), for all three sources.
- Full batches only shows twelve, hides two and is blocked, equal to `fullTraysPreview.requested` (A4).
- The thirty-minute exception is offered as the alternative and shows all fourteen (A5).
- Each risk kind is tested at its boundary: exactly 30 minutes, 31 minutes, and overdue.

## MS-D02-04 — AI interpretation

Depends on: MS-D02-03. Needs a team decision on the model provider.

- English and Arabic requests become a validated ViewSpec, a question, or a failure with a reason, as
  `PreviewResponse` defines.
- Invalid model output is rejected or retried within a limit, and never reaches the renderer.
- Model input contains only authorized fields, with a test that financial data is absent (A9).
- Tests run without network access. Live checks are separate and optional.

## MS-D02-05 — Preferences

Depends on: MS-D02-04, MS-D03-02. Needs a team decision on the Pinecone adapter and preference storage.

- A preference such as the batch capacity is proposed, and kept only after the user confirms it.
- Retrieval is always limited to the current user, with a cross-user test (A14).
- If retrieval fails, interpretation still works without preferences.

## MS-D02-06 — AI evaluation and handoff

Depends on: MS-D02-05.

- A small set of English, Arabic, ambiguous and hostile requests is recorded with expected results.
- Results, known limits and costs are documented for the demonstration.

## MS-D02-07 — Questions about any table

Depends on: nothing for the engine. The model, route and page need the steps named in [progress](progress.md).

- A table that nobody has prepared is described from its values, and a question about it is answered by plain code.
- Nobody, including the model, gets a field or record that a policy does not allow, also not through totals or errors.
- Every answer comes with its evidence, and what cannot be calculated reliably is said instead of guessed.
- A model is judged on tables that were not used while building: `apps/api/tests/datasets/reserved.ts`.

## MS-D02-09 — A personal workspace for any table

Depends on: MS-D02-07. Routes, storage and pages need the agreement named in [personal workspace](personal-workspace.md).

- A table that nobody has prepared gets suggested questions and a first overview, without a model and without a guess about what its names mean.
- Nothing is offered that the person may not have, that the engine refuses, or that would mislead.
- An answer can be kept as a view of one person. Opening it decides access again, uses the data of today, and never calculates with a column that means something else now.
- A new kind of work needs no new code.

## MS-D02-08 — Spoken answers about tables

Depends on: the contract of dataset answers (MS-D03-07). Voices also need a decision about providers and disclosure.

- A calculated answer is worded in English and Egyptian Arabic from its evidence, without a model and without new calculations.
- Missing, withheld and rounded values, several currencies, percentage points and material warnings keep their meaning.
- What a text gives away is known before anything is sent to a provider.
- What is heard is what is on the page, also after the data or the access of the person changed.
