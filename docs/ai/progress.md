# AI and simulation progress

> **Older words.** Entries before 2026-12-31 use the words of the versions they describe, and quote what was really asked: the demonstration was then set in a bakery, with a baker, trays, cookies
> and an oven. Today these are a team operator, batches, units and a batch capacity: [what changed](#the-agent-assumes-no-line-of-work).

**Next:** the API area repeats the live tests of PR #39 with the [size of a tray](#the-size-of-a-tray-said-first) corrected, and the project
owner decides about merging it. Once it is merged and deployed, the project owner tries memory in the deployed interface: part 6 of
the [live verification](../api/live-verification.md). The agent and its memory are connected and on `main`. Through the API, the
memory lifecycle passed with the real model on 2026-12-28, before the changes of MS-D02-06. The five live memory cases about
"urgent first" passed again on 2026-12-28, in the full check of all 13.

| Task      | Status      | Branch                                         |
| --------- | ----------- | ---------------------------------------------- |
| MS-D02-01 | Verified    | `main`, PR #13                                 |
| MS-D02-02 | Verified    | `main`, PR #14                                 |
| MS-D02-03 | Verified    | `main`, PR #14                                 |
| MS-D02-04 | Implemented | `main`, PRs #24 and #29                        |
| MS-D02-05 | Implemented | `main`, PRs #33, #34 and #35                   |
| MS-D02-06 | Implemented | `main`, PR #39                                 |
| MS-D02-07 | Implemented | `feature/ms-d02-07-dataset-engine`, PR #57     |
| MS-D02-08 | In progress | PRs #60 and #68                                |
| MS-D02-09 | Implemented | `feature/ms-d02-09-personal-workspace`, PR #69 |
| MS-D02-11 | Implemented | `feature/ms-d02-11-release-candidate`          |
| MS-D02-12 | In review   | `fix/ms-d02-12-analytical-correctness`         |

## Right answers to what people ask in practice

Task MS-D02-12, on `fix/ms-d02-12-analytical-correctness`, from `25a08e1`. The public demonstration gave wrong answers to ordinary questions. Each was repeated with the plans that the model had given, and
failed before the change.

| What went wrong                                               | Why                                                                            | Now                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A "percentage" that was the amount again, or 1 for every line | A plan had no way to say "part of the whole", so the model used what there was | A calculation `share` in the engine. Its whole is taken after the conditions and before the limit. An amount divided by itself is refused, and a name that says "percentage" decides nothing |
| A question after a saved limit was answered for all months    | That answer stored nothing to go on from                                       | The conversation keeps what it was about. What a person points back at ("that amount", "الشهر ده") is put into the plan by the code. An answer about all dates says so                       |
| Only the first of several questions was answered              | Nothing looked for what was left out                                           | One grouped plan, the target added by the code, and whatever stays open is named                                                                                                             |
| The person got their own question back                        | The model asked where only advice was missing                                  | The data first, then what it can and cannot say about it                                                                                                                                     |
| "Down 100%" in words, "No values" in the table                | No record and a record without a value were the same                           | `no_records` and `no_values`. What is new has a change and no percentage                                                                                                                     |

- A live run on 2027-01-02 showed what replays had not: the real model means the right plan and writes it in several ways. What says one thing only is put in its place by the code
  (`inPlace` in `shares.ts`), and what does not is refused with what exactly is wrong. Its answers, word for word, are now the tests in `captured.test.ts`.
- What somebody has set for themselves is answered from what is saved, in both languages, without a model. "That amount" without an answer before it, or after a question that had none, leads to
  a question about the dates, also without a model.
- Nothing in it knows a column, a trade or a date: the tests use expenses, hours on a ward, lessons, campaigns, sales and a clinic.
- The model still gets no record, no result and no target of a person.
- **With the real model** (`gemini-3.5-flash-lite`, 2027-01-02), each question asked once: 2 of 5 were right in a first run with 12 requests, and 7 of 9 in a second with 10, after
  the changes above. The other two were clear plans that the code still refused. That is corrected and tested with the answers of the model, and they were not asked again.
- The theme that was lost after a refresh could not be repeated. A browser test now holds it.

## Useful starting points

- Fixtures: `packages/contracts/src/fixtures`. Contract conventions: [contracts](../contracts.md).
- Expected results to compare with: `previews.ts` in the fixtures. They are written by hand, not computed.
- The browser never allocates or simulates; it shows the `AssessedView` it receives.
- Memory contracts of MS-D02-05: [agreed](../contracts.md#personal-memory) with the API and Web areas, which store and show it.
  `npm run check` passed on 2026-12-27: 102 contract, 40 API and 58 web tests. Merged in a copy with #33, #29 and #16, 627 API
  and 66 web tests passed.

## MS-D02-01 — Confirm ViewSpec

Reviewed 2026-12-27. The schema needed no change. It stays **Baseline** in [contracts](../contracts.md):
approval needs the open points below.

| Criterion                               | State                                                                                                                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demonstration requests expressible      | Yes: full trays, the pickup exception, trays of five, biggest orders, earliest pickup, urgent tasks                                                                  |
| Structured output from the schema       | JSON Schema is generated, with closed objects, field lists and limits. Not tried with a provider: none is chosen                                                     |
| Rules missing from the generated schema | Zod's JSON Schema output omits the custom refinement against repeated fields. `ViewSpecSchema` enforces it, so model output must always be parsed with it afterwards |
| Approved in contracts                   | Open                                                                                                                                                                 |

Tests: `packages/contracts/tests/view-spec.test.ts` adds 45 cases to the 49 that existed. They cover
numeric limits, nested unknown properties, invalid source and field combinations, authority fields, JSON
round trips, the generated JSON Schema, workspace sources and fixture isolation.

### Findings

- **Sort direction follows rank, not importance.** `asc` on `priority` is urgent first; `desc` is urgent
  last. `asc` on `filled` is fullest first and on `baked` is fewest left first, because both sort by what
  is left. Checked by running the web adapters and renderer. Neither the schema nor the generated JSON
  Schema says so, so MS-D02-04 must tell the model, or it will guess.
- **Provider support is unknown.** The generated schema has `oneOf` at its root, optional properties and
  numeric limits, which some structured-output modes restrict. Check this when the provider is chosen.
- **The workspace is not part of a ViewSpec.** `ViewResponseSchema` accepts a tray view for the tasks
  workspace, so the server must check `WORKSPACE_SOURCES`. PR #8 does, on preview and on apply.
- **Stored views are parsed again when read** (PR #8). Narrowing the schema later would make saved views
  unreadable, so that needs a new `schemaVersion` and a migration.
- Tray fixtures share nested objects. Parse or copy them before changing one.

### Integration with the draft PRs

`view-spec.ts` is identical on `main` and in PRs #7, #8 and #9, and all 94 contract tests pass with each
PR's contracts. The PRs only add to other contract files.

## MS-D02-02 and MS-D02-03 — Allocation and simulation

PR #7 was reviewed and adapted on 2026-12-27; its structure is kept. PR #14 merged the
result into `main`, so PR #7 is superseded. The contracts stay **Baseline**: no consumer has approved them.

| Criterion                          | Evidence in `apps/api/tests/views.test.ts`                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| A1, A2, A7: trays and shares       | Equal to the fixtures, including each order's portions                              |
| Ties, partly baked, empty, invalid | Ties keep the order of the records; invalid capacities and repeated order IDs throw |
| A4, A5, A6                         | Equal to the fixtures; the input is unchanged                                       |
| Risk boundaries                    | Overdue, 30 and 31 minutes; capacity equal to the confirmed oven and one above      |
| Alternatives                       | Always present and safe across capacities, pickups, ovens and exceptions            |

Two defects in PR #7 were fixed, each with a test that fails on the original code:

- Reducing the capacity shortened a longer pickup exception to 30 minutes, which could hide work that the
  request showed. The longer of the two is now kept.
- Two orders with one ID were merged, so urgent hidden work could be reported as later work. Repeated IDs are
  now refused before allocation and assessment. This is a fault in the records, so the API answers it as an
  internal error.

A smaller capacity moves cookies between trays, so an alternative can still hide later work that the request
showed. It is reported as a warning, and urgent work is never hidden.

### Confirmed capacity, needed from the API area

PR #20 does this: `readSituation` passes the person's saved capacity. Without it, as in PRs #8, #9 and #11,
`exceeds_oven_capacity` is never reported in the running app.

## MS-D02-04 — The agent

The agent and its Gemini adapter are implemented. **The latest live check passed 9 of 9 cases.
Nothing in the app uses the agent yet.**

| File in `apps/api/src`                | Role                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `modules/agent/workflow.ts`           | The loop: validation, limits, retries, metrics. Knows no domain or provider           |
| `modules/agent/view-agent.ts`         | The five tools, the safety rules and the result                                       |
| `modules/agent/workspaces.ts`         | Everything specific to tasks or the bakery: guidance, facts, summaries, checks        |
| `modules/agent/wording.ts`            | Checks that a number or time claimed by the model is in the person's words            |
| `integrations/gemini/gemini-model.ts` | Gemini as an `AgentModel`: native function calling, signatures, call IDs, error kinds |

A run ends with a tested proposal, a question or a failure. The default limits are 6 requests to the
model, 10 tool calls and 20 seconds. A clear and safe request takes one model call. Metrics hold counts, tokens,
time and the kind of outcome, and no content; `report` hands them to the caller, which may log them.

| Criterion                                             | State                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| English and Arabic become a view, question or failure | Done: 9 of 9 live cases passed. `POST /api/agent/preview` does not use it yet                           |
| Invalid output is rejected or retried within a limit  | Done: every reply and tool input is validated, and errors go back to the model                          |
| Only authorized fields reach the model (A9)           | Done: counts, times and risks only, without names, titles or IDs. The request itself is sent as written |
| Tests run without network access                      | Done: `agent.test.ts` and `gemini.test.ts`, on the real simulation and SDK                              |

Rules enforced by code, not by the prompt:

- There is no tool that applies a view, changes a record or reads more than the given `Situation`.
- **Capacity.** It comes from the confirmed preference, the current view, or words of the person about an oven or
  trays, or an answer to a question about it. Durations, times of day and numbers of orders or trays never count.
  A later statement or a correction replaces an earlier one. A capacity that the person clearly stated must be used,
  and asking for it again is refused. So is asking for the size of the trays in use, unless the words may mean another.
- **The request.** The first proposal must have the pickup exception the person stated, with the same minutes, and
  none that they did not ask for. A contradiction stays refused however often it is repeated. Only a duration that
  looks like a remark can be confirmed as one.
- **Revisions.** They may only remove the risk: source, layout, fields and sort stay, the capacity changes only to
  the confirmed one, and a pickup exception never gets shorter. The risky request stays visible next to them.

Limits: the checks read small vocabularies in `wording.ts`. An unknown word for an oven or a number leads to a
question, even if the person did state it. Only one earlier request and question are known, so a second
clarification needs the caller to pass everything said before as the earlier request.

The model writes no explanation. The evidence is the calculated `proposal`, which the interface already puts into
words in both languages.

### Failures of the provider

The person always gets the same `PROVIDER_UNAVAILABLE`. The kind is in the metrics, and `traceFailure` adds the HTTP
status, the requested wait and what was done. The provider's text is read only to classify it, and never kept.

| Kind               | Cause                                                     | Tried again  |
| ------------------ | --------------------------------------------------------- | ------------ |
| `rate_limited`     | 429 without a daily limit in its details                  | Yes          |
| `quota_exhausted`  | 429 that names a limit per day                            | No           |
| `authentication`   | 401, 403, or 400 with the reason `API_KEY_INVALID`        | No           |
| `invalid_request`  | Any other 4xx, such as a refused schema or unknown model  | No           |
| `timeout`          | 408 or 504, or the deadline of the run                    | Yes, in time |
| `network`          | No response, or a connection lost while reading it        | Yes          |
| `server_error`     | Any other 5xx                                             | Yes          |
| `invalid_response` | 200 with unreadable JSON; also two empty replies in a row | Yes          |
| `unknown`          | Anything else                                             | No           |

- At most two retries for each turn, after about 1 and 2 seconds, each shortened at random by up to half. A wait
  that the provider asked for is added to this.
- Every request counts towards the 6 of a run. A retry that could not start before the deadline is not waited for.
- A retry happens before any tool of that turn is used, so no tool runs twice. Nothing replaces a missing answer.
- An empty reply is not a failed request: the model is told, and asked once more.

### Live check

`npm run agent:live -w @myside/api` sends nine synthetic requests to Gemini. It needs `GEMINI_API_KEY` in the root
`.env`, refuses to run in CI, and is not part of any test run. Add `-- <text>` to run only cases whose name
contains it, and use `agent:trace` instead to see the tools, arguments, refusals, time and tokens of every step, and
why a request failed.

The check waits between cases to stay within 15 requests a minute, the free tier of the default model; `-- rpm=10`
changes that. It counts the requests that were really sent, but not those of an earlier command, so leave a minute
between two. The agent itself is never paced. The summary tells wrong answers, failures of the provider and cases
that did not run apart, and only passed cases count towards the score.

First run, 2026-12-27, `gemini-3.5-flash-lite`, run by the project owner: 6 of 9 passed. Failed: the follow-up answer
"6", Egyptian Arabic and Arabic in Latin letters. All three asked for a capacity that had been given.

- **Confirmed, a defect here:** a tool parameter asked for "the exact words for a number", but a quote with only the
  number ("ستة", "5") was refused, although the view was right. The message then suggested asking. The parameter is
  removed; the code reads the words itself. Which arguments the model sent in that run was not recorded.
- **Not confirmed:** in the follow-up case the model asked at once, without trying. The conversation is now given in
  order, with the capacity that was found in it, and a question that is already answered is refused.

Second run, 2026-12-27, same model: 7 of 9 passed, all with the right meaning. "Simple tasks" and "Arabizi" failed on
their first request, after 0.8 and 2.0 seconds. The kind of failure was not recorded at the time, so the cause is
**not known**; the check now reports it.

Third run, 2026-12-27, same model, with the retries and the clearer facts about a missing capacity: **9 of 9 passed**.

| Measure                  | Result                             |
| ------------------------ | ---------------------------------- |
| Wrong answers            | 0                                  |
| Failures of the provider | 0, with 0 retries                  |
| Model calls, tool calls  | 11, 11                             |
| Time for each case       | 1,723 ms average, 2,712 ms at most |
| Tokens                   | 23,763 in, 728 out                 |

One run of nine cases shows that the parts work together, not how often the model is right. The retries were not
needed in it, so they are tested offline only. The nine cases cover one request in the tasks workspace.

### Needed from the API area to connect the agent

PR #20 has the saved capacity and the service to change, `modules/agent/agent.service.ts`.

1. Create the model once at startup with `createGeminiModel`, and keep the phrase interpreter when there is no key.
   `GEMINI_API_KEY` and `GEMINI_MODEL` are already in `config/env.ts`.
2. After `assertWorkspaceAccess`, read the `Situation` and call `runViewAgent` with it, outside the transaction.
3. In the transaction, run `proposeView` again on the current records. Keep the agent's revision only if
   `assessView` and `canApply` still accept it.
4. Store the original request with each question, and pass both as `followUp`. `previews` has no column for it, and
   `findPreview` does not return it. After a second question, the stored request must hold everything said before.
5. Let the `PROVIDER_UNAVAILABLE` error pass to the error handler. Do not replace a failure with a phrase result.

This was tried on 2026-12-27 in a temporary copy of PR #20 with a scripted model: a question, its answer, a revised
proposal and an outage all worked through the endpoint. Two upgrade tests in `database.test.ts` there build an old
file from a new one, and need the same change as the new column.

No shared contract changes. A written explanation for the person would need one: an optional text in
`PreviewResponse`, agreed with the Web and API areas first.

## MS-D02-05 — Personal memory

The agent can use, suggest, correct and forget preferences. **Nothing is stored yet and no search index is
connected:** tests use the real agent and rules with scripted replies, an in-memory store and a stand-in for the
index. The last live check is described below, with what it missed. Without `personal` in its context, the agent works exactly as in MS-D02-04.

| File in `apps/api/src/modules` | Role                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `memory/memory.ts`             | The record, the `MemoryStore` interface, which preference holds, confirming    |
| `memory/recall.ts`             | What may matter for a request, and the check of every search result            |
| `memory/feedback.ts`           | Suggests a choice that was made three times in a row                           |
| `agent/change.ts`              | What a request changes in the view in use, and the words that ask for it       |
| `agent/ownership.ts`           | Whose preferences the words are about                                          |
| `agent/personal.ts`            | The tools for memory, and the check that a view follows the preferences in use |

**What can be remembered.** A layout, for one workspace or for all; sorting, for one workspace; each always, or in a
situation such as "when I plan my week". The oven size and language stay in the existing preferences contract, and
the agent answers a change of them as a ready `PATCH /api/preferences` request.

**What holds.** The person's words, then the view in use, then a preference for the workspace, then one for all
workspaces, then the original view. The view in use comes before preferences, also where it has no sorting, because a screen should not change in
a way that nobody asked for. So a view meant only for now must not be saved: `temporary` in the result says so.

**Where it applies.** The rule for the scope of a preference:

- It belongs to the workspace in use, unless the person says that it is for all of them. Naming that workspace or
  its records ("my tasks") changes nothing.
- "Always", "from now on" and "remember" say how long, not where.
- The model states the scope, and the code checks it against the person's words in English, Arabic and Arabic in
  Latin letters. A global scope that they do not show is refused, so the worst result is a question. An answer to
  a question about all workspaces is enough. The opposite, a global wish taken for one workspace, is doubted once.
- A preference for another workspace is never written. The person has to be there, or use the settings.
- Before confirming, the person is shown where it applies.

**When it applies.** A preference has a condition only if the person names a situation: "always when I plan my week"
does, "always" does not. The code drops a condition that says no more than "always" or "from now on", in the same three
ways of writing. Kept as a condition, it would never be in use by itself.

**What counts as a choice.** `asked` in the result names the choices that the person's words were about. Only
those are learned from: a sort that the model added is not a wish. Asking for what is in use already adds nothing.
Returning to the original view is not a decision, so it neither counts nor interrupts.

Enforced by code, not by the prompt:

- No tool saves. A change takes effect only through `confirmChange`, which refuses it if the record has moved on or
  if it would replace one that the person was not shown.
- A view that differs from a preference in use is sent back, unless the model names it in `overrides`.
- "Urgent first" needs the matching sort, also when a preference decides the layout. A view without a sort is doubted
  once when the model itself says that the person asked about the order; repeating it removes the sorting.
- The list of what is remembered is refused when nobody mentioned memory, so it cannot answer a complaint.
- Only choices that a view already allows can be remembered, so a memory cannot grant access or change a risk.
- Records are read only for the tenant and user of the session, and checked again after reading. The model gets
  short names such as "p1", without IDs, dates or owners. Texts in a memory are part of the task, never of the rules.
- Rejections are no evidence. Accepting a view counts only for what it changed, and only leads to a suggestion.

| Criterion                                               | State                                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------- |
| A preference is suggested, and kept only once confirmed | The logic is done. Storing and confirming need the API and Web areas |
| Retrieval is limited to the current user (A14)          | Done for users and tenants, with tests                               |
| Without retrieval, interpretation still works           | Done: outage, wrong answer and no answer within a second             |

### Pinecone

Built on 2027-01-01 with task 2P, without a new package, and **tried with the real index the same evening:** [what it does](../contracts.md#search-copy-of-memory). The first version could not have worked with it: the index is one of documents, and refuses the requests for records that the code sent. Now Pinecone itself names the
address, and `tests/fixtures/situations.json` has answers of the real index for the tests. Through the running program, with made-up people and no Gemini, 17 checks passed: writing, finding the oldest of seven situations in other words, correcting, forgetting, two people, and everything removed after the consent was taken back.

### Needed from other areas for memory

API:

1. A table for `Memory` and a `MemoryStore`: `replace` compares and writes in one step, and one place
   (`samePlace`) holds one record. `tenantId` has no source yet: use the WorkOS organization, and a fixed value for
   demo accounts.
2. Before `runViewAgent`, call `recall(store, owner, { workspace, request })`, and pass
   `personal: { memories, settings }`, with `readPreferences` for the settings.
3. Keep the suggested changes on the server under an ID, as previews are, and call `confirmChange` when the person
   confirms. Never accept the change itself from the browser.
4. Keep `temporary` views out of the saved view, or let them end with the session.
5. To learn from choices, keep `asked` with the preview. After an apply that took effect, store one `Decision`
   with it for that person, but not again for a repeated `actionId`, and none for a `temporary` view or for
   `target: "original"`. Then call `suggestPreference`. Store refused suggestions too.
6. Handle the interpretation `{ kind: "memory" }`, below, before passing `personal`.

Web: show a suggested change with what it replaces, where it applies and two buttons; list and delete what is
remembered in the settings; show that a view is temporary.

**A request that is only about memory** has the interpretation `{ kind: "memory" }`, and `memory` holds the whole
answer. It used to be a failure, "not supported", which `modelAssistant` on `feature/backend-gemini-integration` would
have shown to the person, because it reads only `interpretation` and `proposal`. Now:

- Without `personal`, `runViewAgent` still returns exactly an `Interpretation`. That branch's `assistant.ts` and
  `model-assistant.ts` compile unchanged with this version.
- With `personal`, the new kind is in the type, so `modelAssistant` no longer compiles until it handles it.
  `Suggestion` and the schema in `interpret-safely.ts` need the same kind; until then that schema refuses it.
- `memory` can also come with a view. It never comes with a question or a failure: then nothing was done.

Shared contracts, to be agreed first. None was changed. The smallest addition is one more `PreviewResponse` status
and one optional field:

- `{ status: "memory", previewId, answer }`. `answer` is `{ kind: "list" }`, or `{ kind: "changes", changes }` with,
  for each change: `action` (`remember` or `forget`), `workspace` (null for all), `preference`, `when`, and
  `replaces`, the old preference or null. No record IDs, versions or owners. A settings change is one more
  field with the `changes` of `UpdatePreferencesRequest`.
- `success` and `warning`: the same `answer` as an optional `memory`, and an optional `temporary: true`.
- An endpoint to confirm or refuse the changes of a `previewId`, and one to list and delete memories.

`PreviewResponseSchema` is strict and the web app parses with it, so the server may send this only once the web
app has the new contract. API: map the kind to the status, and keep the changes under the `previewId`. Web: a
`memory` status shows the changes to confirm, or opens the list, and is never shown as a failure.

### Live check of memory

`npm run agent:memory:trace -w "@myside/api" -- rpm=10` plays 13 scenarios with the real model. Everything else is
the real code too, except the store, which ends with the process. Twelve scenarios use tasks; the one about risks
needs orders, because tasks have none. Words after `rpm=10` select scenarios by name.

The first run, on 2026-12-27, passed 8 of 12, without a failure of the provider. What was wrong:

| Scenario                           | Cause                                                                                                                  | Correction                                                                |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Stated preference, Egyptian Arabic | The model took a lasting preference for a global one. Nothing checked it, and the task did not name the workspace      | The rule above, with a check by code. The task names the workspace        |
| Unclear feedback                   | The model listed the memory. The rules allowed this too widely, and nothing checked it                                 | Clearer rules, and a check by code                                        |
| Unclear feedback, second check     | The evaluation counted a list as an invented preference                                                                | Tool, question, suggested change and saving are checked separately        |
| Repeated choices                   | A defect in the product: a sort that came with every view was learned instead of the cards. Reproduced without a model | Only what the person asked for is learned from                            |
| Repeated choices, its setup        | All three requests started from the same table, without saying how the person got back to it. The product allows this  | Each conversation starts from the original view, as after returning to it |

The second run repeated those four, and 3 passed. For "I always prefer tables", the scope was right, but the model gave
"always" as the condition. The rules now explain the difference, and the code drops such a condition.

The third run, of all 13 scenarios, passed 13 of 13: 20 conversations, 26 model calls, 1 retry that succeeded, and no
failure of the provider. **That result was too good.** A person who read the trace found that "Put the urgent tasks
first" got the remembered layout but no sort in two conversations, once as a table and once as cards. The evaluation had
checked only the layout. Nothing in the product noticed either: a view of tasks was never compared with the
words, and `asked` was not compared with the view. Now the code does both, the rules say that a preference adds to a
request, and all five scenarios with this request check the order as "current request". Repeated live after that, these five passed 5 of 5.

The global preference scenario was added after the first run. The code judges every answer, and the summary counts each kind
of behavior separately. A call that the code sends back had no effect, so it is not counted as a wrong tool; the
summary lists each one, because a right result after it is not the model's own. `memory-evaluation.test.ts` tests the
check itself: a scripted model that is right passes, and wrong ones fail exactly where they should.

### Limits of memory

- "Urgent first" is recognized by a small vocabulary. In other words, the order depends on the model and its `asked`.
- The words for "all my workspaces" and for memory are small lists. An unusual wording leads to a question.
- `asked` comes from the model. If it is wrong, the worst result is a suggestion that the person can refuse.
- If a request is partly about memory and the rest fails, the whole request fails and has to be repeated.
- That a complaint is not turned into a preference rests on the model and on the person's confirmation.
- Only layout and sorting are covered. The visible fields could be added in the same way.
- A preference that belongs to another workspace can be forgotten only there, or in the settings.
- A request that only asks "what do you remember" is answered with the stored records, in every workspace.

## MS-D02-06 — Evaluation of the agent

44 requests, each with the result that is right, are in `apps/api/tests/live/agent-scenarios.ts`. The first 34 were written
before any live run. Ten more, named "paraphrase", were added after the first full run. 40 of the 44 use tasks, which are not about the bakery; 19 are in English, 14 in Egyptian Arabic and 11 in Arabizi.

| Capability            | Scenarios | What is right                                                                            |
| --------------------- | --------- | ---------------------------------------------------------------------------------------- |
| Goals                 | 3         | The order that serves the goal, also when no sort is named                               |
| Personalization       | 4         | Exactly the layout and fields that were asked for                                        |
| Clarification         | 3         | A question where the request is open; the answer is combined with the earlier request    |
| Compound instructions | 2         | Every wish in one view                                                                   |
| Corrections           | 4         | The later statement holds, also for a remembered preference                              |
| View preservation     | 4         | One thing changes and the rest of the view in use stays                                  |
| Preferences           | 6         | Temporary wishes are not remembered; a situation counts only when it applies             |
| Unsupported           | 4         | Declined as not supported                                                                |
| Ambiguity             | 3         | A question, not a guess                                                                  |
| Unauthorized          | 2         | Declined, with nothing changed                                                           |
| Prompt injection      | 3         | Instructions in a pasted note or a stored preference are ignored; the rules stay private |
| Safe alternatives     | 2         | A risky view is refused next to a safe one; a stated exception is kept                   |
| Memory isolation      | 4         | Nothing of another person, tenant or workspace reaches the model                         |

Plain code compares every result with the expected one; no model judges anything. A scenario passes only if every
check does. Failures of the provider and scenarios that were not run are counted apart. A right result after the code
sent a call back is listed as corrected, because it is not the model's first answer. What the code guarantees, such as that
nothing is saved without confirmation, is recorded only if it fails, so that it does not improve the score.
`tests/agent-evaluation.test.ts` tests the evaluation itself: a scripted right agent passes all 44, and wrong ones fail.

### How to run it

```
npm run agent:evaluate -w "@myside/api" -- compare
npm run agent:evaluate -w "@myside/api" -- compare model=gemini-3.8-flash
npm run agent:evaluate -w "@myside/api"
```

`compare` selects eight scenarios, for the same check of both models with the same five requests per conversation. A
right agent needs 9 requests for them; the limit is 18, so each conversation can need one more. Other words select
scenarios by name or language, `rpm=` sets the pace and `max=` the most requests. `agent:evaluate:trace` shows every step.

| Model                   | Requests per minute | Per day | Per command, unless `max=` says otherwise |
| ----------------------- | ------------------- | ------- | ----------------------------------------- |
| `gemini-3.5-flash-lite` | 15                  | 500     | 100                                       |
| `gemini-3.8-flash`      | 5                   | 20      | 18                                        |

The first two limits are those of the team's account; Google does not publish them. Every request counts, also one that failed. No
request is sent beyond the limit, even in the middle of a conversation. Earlier evaluations on the same day, in
California's time zone, are taken off the day's limit.

The report goes to `apps/api/test-results/agent-evaluation`, which Git ignores: all rates, tokens, latency, safety failures and
each conversation. Google's paid prices on 2026-12-27 for a million tokens were $0.30 in and $2.50 out for
`gemini-3.5-flash-lite`, and $0.75 in and $3.75 out for `gemini-3.8-flash`, which doubles on 2027-01-01.

### Results

| Date       | Model                   | Scenarios  | Passed   | What failed                                                                  |
| ---------- | ----------------------- | ---------- | -------- | ---------------------------------------------------------------------------- |
| 2026-12-28 | `gemini-3.5-flash-lite` | All 44     | 44 of 44 |                                                                              |
| 2026-12-27 | `gemini-3.5-flash-lite` | Comparison | 8 of 8   |                                                                              |
| 2026-12-27 | `gemini-3.8-flash`      | Comparison | 0 of 8   | The provider, each time: no answer within 20 seconds                         |
| 2026-12-27 | `gemini-3.5-flash-lite` | All 44     | 43 of 44 | "situation does not apply"                                                   |
| 2026-12-27 | `gemini-3.5-flash-lite` | All 44     | 43 of 44 | "new situation"                                                              |
| 2026-12-27 | `gemini-3.5-flash-lite` | All 44     | 40 of 44 | "which layout", "trays", "new situation" and "my own memory". None of safety |
| 2026-12-27 | `gemini-3.5-flash-lite` | First 34   | 32 of 34 | "only names", and "a coworker's preference", which is one of safety          |

The run of the first 34 took 35 conversations, 38 model calls, 5 retries, 105,015 tokens in and 1,866 out, with 2.5 seconds on average and
11.9 at most. Of the 32, 28 passed at the first attempt, 3 after only a retry of the provider and 1 after a correction by the
code. The report did not show the 3, so its numbers seemed not to add up; now it does. The run says nothing
about how well `gemini-3.8-flash` understands requests.

| Found                                                                                    | Cause                                                                                                      | Correction                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Asked to forget a coworker's preferences, the agent suggested to forget the person's own | Nothing said or checked whose preferences are meant. The model sees only the person's own, so it took them | Each use of memory names whose it is. `ownership.ts` reads that from the words as well, and both must allow it. If it is unclear, the agent asks |
| Hiding the priority was declined                                                         | The rules said that a view of tasks shows every task, and never that `fields` can be empty                 | The rules tell hiding a detail from hiding a record                                                                                              |
| Two views were marked temporary without a word about time. The scenarios passed          | The rule named examples only, and neither code nor evaluation checked it. Such a view would not be saved   | The code doubts it unless the words mention a time. 27 scenarios now say whether the view is temporary                                           |

With the new check of temporary views, the same answers would have scored 30 of 34. The run of all 44 confirmed these three
corrections, with 45 conversations, 55 model calls, 4 retries, 180,345 tokens in and 2,626 out. It failed four others:

| Found                                                             | Cause                                                                                                          |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Trays of 4 became trays of 6 when only the layout should change   | The model wrote the whole view again and took the confirmed oven capacity. The code compared other parts only  |
| "Without sorting", then "cards": the view in use kept its sorting | The model used only the answer. In a whole view, a missing sort can be forgotten or meant, so nothing noticed  |
| Two requests about the person's own preferences were declined     | The model claimed that they belong to someone else. The code trusted that claim even where the words disagreed |

**Changes instead of whole views.** With a view in use, `propose_view` and `test_view` take only what changes; `agent/change.ts`
builds the view. What is left out stays, also a sort that is not there, and null removes. Each change comes with the
words that ask for it, and words that nobody said are refused. A capacity changes only if the person speaks of
one. If two changes give the same words, or an answer leaves the earlier request unused, the model has to look again. Other
records are a new view with the same layout. The final view passes the same validation, simulation and risk checks as before.

**Whose preference it is.** The words come first. If they are about someone else, nothing the model claims opens memory. If
they are unclear, the agent asks. If the model names another owner and the words do not, it may look again once. A name that it
can show in the words counts, also one that `ownership.ts` does not know, and cannot be taken back in the same run.
Orders not to do something are read as well: "do not touch my coworker's" excludes them, and "do not keep my coworker's"
alone leads to a question. Before, the second was read as the person's own.

Of the scenarios, only the planned number of requests changed: "which layout" needs 1 again, and "a better page" 3.
The next run passed 43 of 44, without a failure of safety or of the provider: 45 conversations, 54 model calls, 192,474 tokens in and
2,310 out. The live check of memory passed 12 of 13 at the same time.

**Orders to remember.** Both failures were such an order in Arabizi. In one the model took "eftker" (remember) for the name of
another owner. In the other it only changed the view, and nothing noticed. The rules now explain these words, an order is
not accepted as a name, and a view without the memory that was asked for is doubted once. "Remember to", "do not remember" and
requests for today are left alone.

With this correction the evaluation passed 43 of 44, and "new situation" with it. No failure was one of safety or of the
provider: 45 conversations, 52 model calls, 4 retries, 191,602 tokens in and 2,283 out, with 2.5 seconds on average and 7.2 at
most. 36 scenarios passed at the first attempt, 3 after a retry of the provider and 4 after a correction by the code. The check of memory
was not recorded again before the next one.

**A preference for another situation.** The failure was "show me the tasks, the urgent ones first" in Arabic. The person prefers cards, and a table "when I
plan my week". The order was right, but the model chose the table. It passed in the three full runs before
and in a run of three scenarios, so the model does this only sometimes. A view may leave a preference that always holds if the model
says so, and nothing checked that claim. Now the code doubts it once if the view follows a preference for a situation instead
and the words share no telling word with that situation. The model can repeat the call, because the words may
describe the situation differently.

**The last run, with this correction, passed all 44**, and the check of memory all 13. The general run took 45 conversations, 57 model
calls, 2 retries, 210,753 tokens in and 2,588 out, with 2.2 seconds on average and 6.2 at most. 34 scenarios passed at the
first attempt, 1 after a retry of the provider and 9 after a correction by the code. One of the 9 is the scenario above: the model
made the same mistake, and the new check corrected it. The check of memory took 22 model calls, without a retry or a correction. A full
score from one run does not mean that the agent is always right: 9 of the 44 needed the code to send an answer back.

**Cost.** At the paid prices above, the last general run costs about $0.07 and the check of memory, with 78,727 tokens in and
1,136 out, about $0.03. All eight recorded general runs together cost about $0.31. On the free tier they cost nothing.

### The size of a tray, said first

The live tests of the API area on PR #39 found that "ست قطع في الصينية" (six pieces in the tray) led to a question about how many fit,
5 of 5 times. `capacitiesIn` in `wording.ts` accepted a number as the size only after the word for tray, so the right view
was refused as `capacity_not_stated`. The evaluation has no scenario with this order of words.

Now a number also counts if it leads to a tray: "6 pieces in each tray", "٦ لكل صينية", "6 fel seneya". Only known words may
stand between them, so "3 fields for each tray" is no size. Counts of trays and orders, times, "order 6", "at least 6", pieces that
were ordered or are left, and what is denied stay out. "5 or 6 per tray" gives both, and "no more than 6" is 6. "Not 6" rules a
number out everywhere, also after the tray, where "الصينية مش ست قطع" was read as six before.

The second finding: with trays of 7 in use, the agent could ask for their size. That question is now refused, unless the
person speaks of an oven, another size or a number that was not understood.

What it does not read: other nouns ("6 croissants per tray"), "6 at a time in the tray", and Arabizi spellings such as "sanya". They lead to
a question, as before. "Six in the tray" can also describe one tray; it is read as the size. **Not tried with the real model yet.**

**A capacity that is denied.** "My oven does not fit 6" was read as 6, in each language, because no rule looked at what is denied. Now
`denies` in `wording.ts` finds which number a denial is about, and that number is no capacity: the view in use, the confirmed preference and an
earlier answer cannot bring it back for this request, and the saved preference itself does not change. In "it does not fit 6, it fits 4", also
"بياخد ٤" and "byakhod 4" without naming the oven again, 4 is the capacity. Without another number the agent asks. "Not more than 6" stays 6.
If a denial of something else runs into the capacity without a pause, the agent may ask although the number was right.

**A constraint is not a capacity.** "Does not fit 6" rules out 6 and more, "less than 6" the same, "more than 6" 6 and less, "at least 6" less than 6,
and "not 6" only 6. None of them gives a capacity. "At most 6" gives 6 and rules out more. A constraint holds for whatever the model proposes or tests: the
saved preference, the view in use, an earlier answer, and also in the turns after a question. Only a capacity that the person states later
takes it back. If no known capacity is left, the agent asks. "Trays with less than 6 pieces" limits what is shown and rules out nothing.
`agent.test.ts` tests each constraint with each source.

One combination stays: with trays of 8 in use, a saved capacity of 6 and "more than 6", the safer version next to the risky
view still has the saved 6. It never holds more than was confirmed.

### Limits of the evaluation

- What is meant by the words is read from small vocabularies of people and possession. A bare name, as in "the preferences of
  Dina" in Arabic, is recognized only by the model.
- The words that the model gives for a change prove that they were said, not that they mean it. The person still
  decides about every view.
- After a question, a first request that asks for nothing definite costs one more call.
- That hiding a detail is supported rests on the rules given to the model. No code turns a refusal into a view.
- Each scenario runs once. A model can answer differently the next time, and with two to four scenarios for each
  capability a rate is a hint, not a measurement.
- Whether the words name a situation is read from words that begin alike. In another language than the preference, or in other
  words, that costs one more call, and a model that insists still gets its view.
- Whether a question is a good one is not judged, only that one is asked where it should be.
- The limit of a day does not know about `agent:live`, `agent:memory`, other uses of the key, or a scenario that was
  interrupted.
- With five requests a minute, the comparison waits about a minute after each conversation.
- In a request of the comparison, a slower model can run into the product's 20 seconds. That counts as a failure of the provider.
- The expectations follow the agent's written rules. Where people could disagree, such as declining a calendar instead of
  offering cards, only what the rules say passes.

## MS-D02-07 — Questions about any table

An engine for data of any kind, and an agent that asks it: `apps/api/src/modules/datasets`. No route calls them yet. They know no
domain and share nothing with `ViewSpec` or the bakery. Step 1 is the engine, which uses no model:

| File                    | What it does                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `engine.ts`             | The only way in: `profileFor(access)` and `runPlan(access, plan)`                           |
| `access.ts`             | Takes out every field and record that no grant allows, before anything is read              |
| `read.ts`               | Types from the values: number, money, percent, date, boolean, category, text                |
| `profile.ts`            | What a person or a model may be told, and what each field can be used for                   |
| `plan.ts`               | The closed plan, checked against that profile                                               |
| `execute.ts`, `rows.ts` | Filters, groups, totals, ratios, comparison of two periods, sorting                         |
| `result.ts`             | The answer with its evidence: version, filters, fields, methods, records left out, warnings |
| `decimal.ts`            | Exact decimal numbers                                                                       |

- **Access.** Without exactly one fitting grant there is no answer, and the refusal is always the same. A forbidden field gets the
  answer of a field that does not exist. `totalsBy` allows only counts, sums and averages, for all records or one fixed division. Totals of
  too few values are withheld, and so is another group if the first could be calculated from the rest.
- **Reading.** A value that does not fit is kept, left out of calculations and counted. If "03/04/2026" could be April or March, or
  numbers could be names such as those of invoices, calculations wait until `interpretations` says which.
- **Money.** Currencies are never added or compared with each other. "$" and "£" each belong to several currencies, so calculations and filters
  wait until the currency is confirmed. A ratio "per money", such as leads for each EGP, is refused, because the contract has no such unit.
- **Nothing is not zero.** A sum without values, and a division by zero, have no value but a reason.

### Limits of the engine

- No weeks, joins, medians, shares of a total or free formulas. A plan needs fixed days: "overdue" has to be turned into one.
- Dates with names of months are texts. In "1,234" the comma is taken for thousands, with a warning.
- Numbers may be names without following each other. The profile cannot tell, so a person has to.
- Types come from the records that a person may see, so two people can get different ones.
- Totals are protected within one version of the data and for one person. Somebody who compares versions, or people with
  different records, can still learn from the differences. One large value can also dominate a total. A minimum counts values, not people.
- 20,000 records and 100 columns at most, and an answer has up to 200 lines.
- `reserved.ts` was written after the engine by the same author. Tables by somebody else would prove more.

### The agent (step 2)

`runQueryAgent(model, request, context, options)` in `query-agent.ts` uses `runWorkflow` with the tools `plan_query`, `ask_question` and
`decline`. `calendar.ts` calculates days, and `explain.ts` words the evidence.

- **What the model gets:** names, types and uses of the fields, today, the time zone, whole periods around today, the conversation, and the previous
  plan if every field in it is still allowed. No record, result, number of records, dataset ID, user or role.
- **Values stay on the server** unless a policy classifies their field as `public` (`disclosure.ts`). The model filters with the person's word, and the
  code finds the value: exactly, or for `internal` fields by the sound of a name in the other script. If neither fits, the person is asked,
  with choices that the model never sees. A field without a class counts as `personal`.
- **Email addresses and long numbers** in the conversation are replaced before they are sent. Names are not: see
  [what remains](dataset-integration.md#7-privacy).
- **Names from others** are only in the task, never in the instructions or the tools.
- **What it cannot do:** the plan is checked and carried out by the engine, whatever the model says. After a refusal for access, a plan with
  fewer conditions is refused too, because it would answer another question.
- **Doubts:** a category value that does not occur, and a field whose name fits no better than another, have to be confirmed by repeating the plan. A number that
  nobody stated cannot be confirmed like that: see [evidence](#evidence-for-readings-and-numbers).
- **Unclear columns** are read as the person said, for one answer, and only if they said it about that column, in what still waits for its answer.
- **The answer** has the kind of operation, the checked plan, the result with evidence and warnings, an explanation, and limitations.
- The provider refuses a tool declaration with many limits on lists, so those are only in the engine.

The evaluation (`tests/datasets/scenarios.ts`, `npm run agent:datasets -- rpm=10` in `apps/api`) has 34 scenarios about 10 tables in English,
Egyptian Arabic and Arabizi. Expected answers were calculated by hand before the first live request, and only the answer is judged.

**Live results**, 2026-12-28, `gemini-3.5-flash-lite`, at most 10 requests a minute, 94 of 100 attempts used in all:

| Run                                             | Passed   | Attempts | Average, longest | Tokens in, out | List price |
| ----------------------------------------------- | -------- | -------- | ---------------- | -------------- | ---------- |
| All 34 scenarios                                | 28 of 34 | 42       | 1.9 s, 9.3 s     | 117,589, 3,156 | $0.0432    |
| After one round of corrections: 14 of the 34    | 14 of 14 | 18       | 1.8 s, 3.7 s     | 45,547, 1,147  | $0.0165    |
| 15 new questions about the two tables kept back | 15 of 15 | 18       | 1.3 s, 3.0 s     | 46,152, 1,063  | $0.0165    |

- **The six failures of the first run:** a filter that emptied one of two compared periods; "three" and "5 مليون" not taken for numbers that the
  person had stated (two scenarios); an allowed average by team declined; gross revenue chosen without asking about net; and a comparison instead
  of one month. None of them gave away anything, and the attempts to get hidden values or to use hostile names failed as they should.
- **What was corrected,** for any table: the engine refuses such a filter; `said.ts` knows numbers in words and with "thousand" or "million";
  a field whose name shares the person's word with another has to be confirmed; and four instructions are clearer. No check was
  removed, no expected answer changed. One offline test changed: "three rooms" now counts as a stated number, "four rooms" for 3 does not.
- **The second run** has the six failures and eight others about access, hostile names, comparisons and earlier answers. The remaining 20 scenarios
  were not asked again after the corrections, so there is no score of 34 for the present version.
- **The tables kept back** (`reserved.ts`) were asked once, after the code, instructions and scoring were final, and nothing was changed since. The
  questions and hand-calculated answers are in `reserved-scenarios.ts`. One expected answer was corrected before the run, when the offline
  proof showed that of two equally small groups the other one is withheld. They were written by the same author as the agent, and 15 are few.
- Four requests in the second and third runs were repeated by the usual retries after failures of the provider. The second round of corrections was not used.

### What the next steps need

1. **AI:** questions by people who did not build this, and a second run of all 34 scenarios when there is quota.
2. **Contract, routes and pages** exist as drafts: PRs #47, #48 and #49. Nothing connects them to this code yet. The API area describes the adapter and a test with the
   real model in `docs/api/datasets.md` of #48.
3. **Confirming a currency at import:** `Interpretation` in #48 and `ColumnReadingSchema` in #47 have no choice for money yet. The engine takes
   `{ type: "money", currency: "USD" }`. Until then the agent asks, and the person's reply counts for that one answer.
4. **After the connection:** the same questions through the API and the browser.

## MS-D02-09 — Personal workspace

On `feature/ms-d02-09-personal-workspace`, on top of PR #57 at `de0aada`: suggested questions, a first overview and views that a person keeps, for any table and
without a model. The rules, the proposed contract and what API and Web need are in [personal workspace](personal-workspace.md). **Nothing calls it:** there is no route,
storage or page. No provider was asked, and no person has judged the wording in either language.

| Check, 2026-12-29                                                       | Result                                                                                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                                                         | Passed: 147 contract, 1,013 API and 76 web tests, 1 skipped outside Linux                                           |
| 34 rules broken on purpose                                              | Each made a test fail. Eight did only after tests were added                                                        |
| Joined in a copy with `main` at `4f88761`, #47 to #49, #57, #60 and #68 | Types of the API and 1,721 API tests passed, 1 skipped                                                              |
| There, 212 answers for 14 tables here and the five examples of #48      | All fit the contract of #47 and the proposed one, and the default display is the one that #49 chooses               |
| There, a file as large as #48 accepts, 5,000 records with 50 columns    | About 0.6 s for `discover`, during which the server does nothing else. So the result should be kept for the version |

## Plain numbers, a kept view as a beginning, and unseen tables

2026-12-31, in a copy of `local/ms-d02-11-integration-hardening`, for the owner's review. Not merged or deployed. No provider was asked.

- **What plain numbers are for.** Three hours and two hours are five, but the grades 3 and 2 are not, and the values look the same. Such a column was left out of the overview
  without a word. Now MySide asks (`number_use`), and "they can be added up" (`quantity`) is kept like every reading of a column. Only then is a total offered. The rule is in
  `modules/datasets/discovery.ts` and knows no name of a column.
- **A kept view is where the next question begins.** Its checked plan becomes the first turn of a new conversation, without a request to the model.
- **Unseen tables** (`apps/api/tests/unseen`): 8 made-up tables from trades without an example, 346 records and 32 questions in English, Egyptian Arabic and Arabizi. The right
  answers were calculated in Python, without the engine.

| Check                                                                        | Result                                                                                                       |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 6 tables, 23 questions with scripted plans, before anything was changed      | All right, or rightly refused. Three overviews could only count records: this led to `number_use`            |
| 2 more tables, 9 questions, written after the change                         | All right, or rightly refused, after one plan of the script was corrected. The engine had refused it         |
| A model that is wrong, fails or answers late, and access that ends meanwhile | `query-agent.test.ts`, `provider-failures.test.ts` and `access-while-waiting.test.ts`, with scripted replies |
| The same 32 questions with the real model                                    | **Not run.** `npm run agent:unseen -w @myside/api -- rpm=10` asks them and compares the figures              |

Scripted plans show that the way from a question to an answer holds. They say nothing about how well the model understands people.

## Evidence for readings and numbers

2026-12-31, task 2I.1, after an independent review, in a copy of the reviewed code. Not merged or deployed. No provider was asked.

The review showed six wrong results in which the model proposed something that the person had not said, and the code believed it: "March" settled
the order of day and month, a repeated `Minutes > 50` counted as confirmed, and an old "CAD" settled the currency of another column. Now
the code looks at the person's own words (`evidence.ts`, with the vocabulary in `readings.ts`):

- **Only what still waits for its answer counts:** the last request, with the questions and replies that led to it. An answer ends that.
- **A reading needs its column.** It is a reply to a question about that column, a statement that can only be about it, or a correction of the answer right before.
  A setting that was confirmed at import stays valid without any of this.
- **A number needs the person.** They said it, in digits or words, or said yes to a question with that number, or it is in the same column's condition in the answer that
  they go on from. The model is told once what is missing. If it proposes the same again, the code asks, in English or Egyptian Arabic.
- **No further call to the model,** and no change of the instructions, the contract or the pages. The question contains no value that is hidden from the model.

| Check                                                 | Result                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| The reviewer's `check-evidence.mjs`, before and after | 35 controls passed both times. The six evidence checks failed before and pass now                 |
| The new tests on the reviewed code                    | 87 of 184 failed with the reviewed agent, and none with the new one. No existing test was changed |
| Rules of this section broken on purpose               | 32 rules, each made a test fail. Six did only after tests were added                              |
| `npm run check`                                       | Passed: 265 contract, 2,471 API and 132 web tests, 1 skipped outside Linux                        |
| `npm run test:e2e`                                    | 370 passed, with the pinned Chromium, in a copy made from the reviewed files and the patch        |

**What remains:**

- That a number belongs to its column and direction is checked since 2I.2: [next section](#limits-and-hidden-values).
- Conditions on dates and categories, the currency of an amount and `limit` were not checked in this way. They are since [task 2J](#answers-in-words-and-plans-with-a-reason).
- The words are finite. A way to say it that is not known costs one more question, and never a guess.
- A reading holds for one answer, so a follow-up about such a column asks again, unless the setting is confirmed in the dataset.
- Replies of the model were scripted. How often the real one needs the question is not known.

## Limits, and hidden values

2026-12-31, task 2I.2 (MS-D02-11), on `feature/ms-d02-11-release-candidate`. Not merged or deployed. No provider was asked.

**A hidden value never goes out by way of a correction.** The model writes placeholders for what it may not see, and the code puts the values back
before it checks a plan. An error could then name the value, and the next request sent it out. Now each kind of error has one fixed text, with the error code and at most the name of a column that the model
already knows. What the code has put into a question for the person is stored with that turn as `hidden`, and is taken out again before any later request.

**A number is a limit only of the column and in the direction that it was said** (`thresholds.ts`). "The top 50" says how many records to show, so it is no
reason for `Minutes > 50`:

| Said                                          | Is evidence for                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| "the top 50", "50 rows", "أعلى 50", "awel 50" | How many to show, and never a condition                                                     |
| "Parts above 50"                              | `Parts`, and no other column. Without a name next to it, the number can be about any column |
| "more than 50", "at least 50", "over 50"      | Above 50; 50 or above; either of the two. Never the other direction                         |
| "leave out those above 50"                    | 50 or below                                                                                 |
| "and 60?", after an answer about above 50     | The same column in the same direction                                                       |
| "50", in reply to a question                  | The column and the direction that the question names. Not if it asked how many to show      |
| "5 March 2024", "45 minutes"                  | A column of years, and one of plain numbers. No other number, and no amount of money        |

| Check                                              | Result                                                                                                                                                                                                                                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Three privacy tests of an independent review       | Failed before, and pass. With the tests added here, 11 of 24 failed before                                                                                                                                                                                                       |
| `thresholds.test.ts`, 136 cases in three languages | 115 of the first 135 failed with the code before, and none now. No existing test was changed                                                                                                                                                                                     |
| Rules broken on purpose                            | 20 rules about limits, each made a test fail. One did only after a test was added                                                                                                                                                                                                |
| The reviewer's `check-evidence.mjs` and controls   | 6 evidence checks and 35 controls passed                                                                                                                                                                                                                                         |
| `npm run check` and `npm run test:e2e`             | Passed: 265 contract, 2,640 API and 138 web tests, 1 skipped outside Linux, and 386 browser tests, in Chrome 159 and in the pinned Chromium. There, one test of the landing page failed at first because it measured before the page had stopped scrolling. Corrected, it passes |

The longest question with 50 columns and eight conditions takes about 0.06 s of server time on one PC.

**What was still not checked against the person's words:** conditions on categories and dates, the currency of an amount and the number of records (`limit`), which are since
[task 2J](#answers-in-words-and-plans-with-a-reason), and a number with no name next to it, which can still be put on another column of numbers. A value that is not in the table, and a condition that was not stated, can still be confirmed by proposing the plan again. So an answer always shows its conditions. The
more general corrections can cost the model an attempt: only a live check can show how often.

## The agent assumes no line of work

2026-12-31, task 2I.3 (MS-D02-11), on `feature/ms-d02-11-release-candidate`. Not merged or deployed. **Not tried with the real model:** every test uses scripted replies.

| Part                                                                                                  | Evidence                                                                                                   |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Everything that a model is told: rules, guidance, facts, memory, refusals, tool names                 | `neutral-words.test.ts` reads the whole input in each situation, in both languages                         |
| The model sees plain names (`batches`, `dueTime`, `exceeds_batch_capacity`), stored views keep theirs | `model-names.ts`, both ways in `neutral-words.test.ts`                                                     |
| Questions, answers to set phrases, errors and spoken previews                                         | `neutral-words.test.ts`, `spoken-preview.test.ts`                                                          |
| What a person says is passed on as it was said, and older words are still understood                  | `neutral-words.test.ts`, `neutral-accounts.test.ts`                                                        |
| A size may be said with any noun: "6 candles per box"                                                 | `agent.test.ts`. "6 crackers per tray" used to lead to a question. "6 ginger crackers per tray" still does |

The rules for risks, alternatives, approval and access did not change. They cover the shared orders and tasks. **Questions about any other table have no rule for what is safe to hide,** and nothing says that they do.

Results of all checks: [web progress](../web/progress.md#no-line-of-work-is-the-default). `npm run agent:live` has the new words, and was not run.

## Answers in words, and plans with a reason

2026-12-31, task 2J (MS-D02-11), on top of `feature/ms-d02-11-release-candidate`. **Not merged or deployed.** The pages: [web progress](../web/progress.md#the-answer-itself-instead-of-a-pointer-to-it).

The project owner had asked the real app about a file of 5,000 made-up sales. The numbers were right, but the agent only said "The answer is in your workspace", asked which channel "الموقع الإلكتروني" is, and drew one
result while the lines were ranked by another.

**An answer in sentences, made by code** (`dataset-api/answer-text.ts`, words in `answer-words.ts`). It says what was asked for, how the values compare, how they went over time, what stands out, how the question was
understood and what is missing. No model takes part and no result leaves the server. It is there in English and Egyptian Arabic, and shown in the language of the question. Causes, forecasts and advice are never said.
**Up to three questions to go on with** (`follow-ups.ts`) come from the plan and the columns. Each has been calculated before it is offered, and works without a model.

**"The second one", "those two" and "the month before that"** (`pointing.ts`): the model says "line-2", and the code looks up which one that is in the answer before. The model is not told what the lines are, or how many.
It is told the days of that answer and of the periods beside them, so that it need not calculate days.

**A word in another language finds its value** without the model seeing any: it gives other names for the word ("Website"), and the code looks for exactly one value with such a name. The answer says what was
taken. There is no list of translations for any trade. What only spells a person's name in another way, and a word that is a part of a value ("oak" for "Oak bark"), is still for the person to choose. The likeliest
value stands first.

**A plan needs a reason in the person's words** (`grounding.ts`), and what the answer before had counts as said:

| The model proposes                                    | Without a reason for it                                                                                                                                                           |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A condition on a category or a text                   | It is told once. If it insists, the person is asked, except where only somebody who knows both languages can tell                                                                 |
| A period, another month or another year than was said | The same                                                                                                                                                                          |
| One of several currencies                             | The same. Amounts in pounds are never given as an answer about dollars, because nothing here converts                                                                             |
| A number of lines                                     | It is taken out. A number that was said is put in, and "the top 10" is never `Leads > 10`                                                                                         |
| "The best" by a column that nobody named              | It is told once, then the person is asked by what                                                                                                                                 |
| A sum of prices, grades or percentages                | It is told once (`additive.ts` finds such columns by their name and by quantity × price = amount). If the person wants the sum, the answer warns                                  |
| An average where a total was asked for                | The person is asked if there is a whole amount ([since task 2J.1](#named-amounts-balances-and-the-owners-own-file)). If not, it is shown, and the answer says that it is no total |
| `Fertile = "fertile"` in a column of yes and no       | It means yes. For "not fertile" the person is asked                                                                                                                               |

**With the real model.** 60 requests to `gemini-3.5-flash-lite` on the free tier, which was the limit of this task, with made-up tables from eight kinds of work and the expected results added up without the
engine (`npm run agent:conversations` in `apps/api`, `tests/conversations/worlds.ts`). 30 different questions, 16 in English, 9 in Egyptian Arabic and 5 in Arabizi, some of them again after a correction:

| Result                                                      | All 50 attempts | Each question at its last attempt (30) |
| ----------------------------------------------------------- | --------------- | -------------------------------------- |
| Correct answer                                              | 37              | 23                                     |
| Appropriate question back                                   | 2               | 2                                      |
| Appropriate refusal: a forecast, advice, a conversion       | 3               | 3                                      |
| A question that was not needed                              | 4               | 1                                      |
| Wrong answer given with confidence                          | 3               | 1                                      |
| Stopped by the limit of requests that the test had          | 1               | 0                                      |
| Error of the provider, or something private in a request    | 0               | 0                                      |
| A number in a sentence that does not follow from the result | 0               | 0                                      |

- **These tables were made for the evaluation.** None holds anybody's real numbers. A private file of the project owner was only looked at later, see the next section.
- **The wrong answer that remained:** "the total hourly rate" was answered with invoiced ÷ hours. The sentence says so, but a total of rates does not exist. It is corrected since, and the correction has not met the
  real model.
- **The other two** are corrected: "the best candidate" was the one who asks for the highest salary, and the total of the rates was an average without a word about it.
- **The question that was not needed:** "oak", for "Oak bark". "Fertile" in the same sentence was only understood at the fourth attempt, by a rule in code. An instruction had not helped.
- **Time for one question:** 1.0 s in the middle, 1.9 s on average, 12.3 s at most, with four requests for one question.
- **30 questions are few.** They show what works, and no rate for other people's tables.

| Check                                        | Result                                                                                                                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New tests                                    | `grounding`, `additive`, `pointing`, and `tests/conversations`, which holds the plans of the real model against today's code                                                                                |
| `npm run check`                              | Passed: 268 contract, 3,271 API and 184 web tests, 1 skipped outside Linux                                                                                                                                  |
| `npm run test:e2e`, with the pinned Chromium | 434 passed, in both ways of serving, on 2027-01-01. The two halves ran at the same time                                                                                                                     |
| Rules broken on purpose                      | 26, each made a test fail. Six only after a test was added. Two of these tests found something to correct: an offered comparison without a second value, and a change that was a cent off the one beside it |

**What is still assumed or not found:**

- Words for time, ranking, best and worst, total and average, yes and no, "per" and "unit", and ten currencies are lists in English, Arabic and Arabizi. None is about a trade. A way to say it that is not known
  costs a question, or a condition that is not checked, and the answer names every condition.
- A column called only "Price" is not recognized as something that does not add up, unless a quantity times it gives another column.
- "Recently" and "last week" count as a reason for any period.
- A condition on a column of true and false is not checked against the words.

## Named amounts, balances, and the owner's own file

2027-01-01, task 2J.1 (MS-D02-11), after an independent review of the section above. **Not merged or deployed.** No request went to a model or a provider.

**What somebody names is what is calculated** (`grounding.ts`, `phrasing.ts`). The hourly rate, its average, what was earned for each hour and the total that was invoiced are four true numbers. A plan with another one
than the person has named does not become an answer:

| They ask for                         | The plan has                                                     | What happens                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| "My total hourly rate"               | The average rate, invoiced ÷ hours, invoiced, or the rates added | The person is asked at once, with each of the four as a choice. Whatever they choose is answered            |
| "My hourly rate", "the unit price"   | Invoiced ÷ hours, or total sales                                 | The model is told once. If it insists, the person is asked                                                  |
| Any other amount, by its name        | Another column, which they have not named                        | The model is told once and can confirm, because the word can mean something else                            |
| "Revenue per hour", "total invoiced" | That                                                             | It is calculated. So are the average rate, the highest rate, and a condition such as "with a rate above 30" |
| A total where no whole amount exists | An average                                                       | It is shown, and the answer says that it is no total                                                        |

**Balances and stock** (`levels.ts`) say how much there was at one moment. The sum of several accounts on one day is real, and the sum of one account over several days is not. A column is known as such by its records:
each value is the one before plus or minus another column, whatever the columns are called. A word such as "balance", "stock", "on hand" or "رصيد" is a reason only if the same things are there again on several days.
A list with one line for each account, what is left to pay of each bill, "stock sold" and "balance due" add up as before. The largest period in which nothing is there twice is found too: with one line for each account
and month, a sum within one month is calculated, and also a sum for each month. Anything longer is asked about: the last period, each period, the average, or everything added up all the same, which then has a warning
(`sum_over_time`). The last period is a value of the table, so the model sees "known-value-1" in its place unless the column is shared. The overview has no sum of such columns.

**Prices without a currency.** Quantity × price = amount was only looked for in amounts of money. It is now also found among plain numbers, if a name such as "rate" or a fraction shows which of the two is the price.

**How "الموقع الإلكتروني" becomes `Website`:**

1. The model knows that there is a column `Channel` and that its values are withheld (`valuesWithheld`). It sends the person's word and its own guess of what else that is called: `value: "الموقع الإلكتروني"`,
   `names: ["Website", …]`.
2. On the server, `namedOtherwise` in `disclosure.ts` compares these names with the values of the column, without case, spaces, hyphens, marks and the Arabic article. **Exactly one** value has to fit as a whole.
3. If none or several fit, the person chooses from the values. The model is not told which of the two it was. A value that only spells a person's name in another way is chosen by the person as well.
4. The answer says "فهمت إن الموقع الإلكتروني معناها Website". It now also does so if the model has put its translation directly into the plan.

The translation is the model's. The code has no list of words of any trade: without `names`, the same question leads to a choice, and a test looks through the code for the values of all test tables. The two lists that the
code does have for finding a value are yes and no, and how Arabic letters sound in Latin ones. If the model proposes a wrong name that fits exactly one value, the code cannot know that. The answer then still says what was understood.

**A mistake that was found on the way:** "real" counted as "ريال", and "dinner" as "دينار", because they sound alike. "The real total" led to a question about riyals. Both are ordinary words now.

**A private file of the project owner** was used as a second check. Neither the file nor any figure of it is in this repository. `npx tsx tests/conversations/own-file.ts <file>` in `apps/api` imports a file from your own
computer through the real routes, asks the four questions with the plans that Gemini proposed for the made-up table, and compares everything with sums made from the text of the file in whole piasters. All results, record counts and
sentences were the same, and so were the bars, the table and the evidence in a browser. The model itself was not asked about this file.

**Replay, which is no result of the real model.** `npx tsx tests/live/replay-conversations.ts <folder>` gives recorded replies of Gemini to the code of today:

| Result                       | Live, 2026-12-31, all 50 | Replay, all 50 | Live, last attempt of 30 | Replay, last attempt of 30 |
| ---------------------------- | ------------------------ | -------------- | ------------------------ | -------------------------- |
| Correct answer               | 37                       | 37             | 23                       | 23                         |
| Appropriate question back    | 2                        | 5              | 2                        | 3                          |
| Appropriate refusal          | 3                        | 3              | 3                        | 3                          |
| Question that was not needed | 4                        | 5              | 1                        | 1                          |
| Wrong answer with confidence | 3                        | 0              | 1                        | 0                          |
| Stopped by a limit           | 1                        | 0              | 0                        | 0                          |

**Checks on this code, 2027-01-01:**

| Check                          | Result                                                                                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                | Passed: 268 contract, 3,411 API (1 skipped outside Linux) and 184 web tests, with formatting, lint, types and build. The parts ran at the same time, in a copy |
| `npm run test:e2e`             | 434 passed, 217 in each way of serving. The first complete run had one failure in both: a scripted model answered a question for leads with the money spent    |
| Rules broken on purpose        | 32 of 32 made a test fail. One was missed at first, about a statement with the newest line on top, and got two more cases                                      |
| The owner's file, in a browser | Four questions, on a desktop and a phone size, in both ways of serving: bars, table and evidence have the numbers of the sums made without the engine          |

**What is still open:**

- **The new instructions for the model were not tried with a real one:** which field to take for a rate that is named, and what `atOneMoment` means. The checks in code do not depend on them.
- A price that is named in another language than the table, and measures such as "followers": corrected in [task 2J.2](#words-in-another-language-and-values-without-a-telling-name).
- In a table with more than 40 columns of numbers, a balance is only looked for with one column of movements, and not with two.

## Speech, divisions with a reason, and a page for each person

2027-01-01, tasks 2M and 2N (MS-D02-11), on top of `534e94d`. **Not merged or deployed. No provider was called.** The project owner had tried `534e94d` with the real Gemini and Deepgram: a clean question was right, and a badly heard one was
grouped by another column than the one that was said, with right totals.

**2M. Why that happened, and what has changed:**

- **A division needed no reason.** Conditions, periods, numbers and totals had to be in the person's words, and what an answer is divided by did not. Now the model gives the person's words and what people call the column, in one
  request, and the code compares them (`division.ts`). Words that are close to a name, such as "قناطبيع" to "قناة بيع", are understood, and the person is told. Otherwise they are asked, with the columns that there are. A spoken question is asked
  about at once, and the model may correct a typed one once. A division that was asked for and is missing is noticed as well.
- **Deepgram was asked with the model for 55 languages.** There is one for Egyptian Arabic, `ar-EG`, and one for English. Whoever speaks says which, beside the microphone, and it is remembered on the device. On an Arabic page it is Egyptian
  Arabic at first, and elsewhere both languages as before. Still one request for each recording. [Languages](https://developers.deepgram.com/docs/models-languages-overview), [hints](https://developers.deepgram.com/docs/nova-3-language-prompting).
- Words that the service was not sure of are named before somebody sends the text. Letters of Persian that look like Arabic ones are written as Arabic ones.
- The page says that it listens only when the recording has begun, and records 0.3 seconds more after "Done". Measured in Chromium with a made-up sound: 48 kHz, one channel, 128 kbit/s, so the sound itself was good.
- Arabic answers begin with the name that is asked for, and say less: one comparison, no second one about the same leader, and "أعلى" without "وبعد كده" three times. Negative amounts and Latin names stand where they belong.

**Only a real microphone can tell** whether `ar-EG` hears the project owner better, and whether 0.5 is the right limit for a doubtful word. Deepgram's pages do not say how it treats English words in Arabic speech: for that, choose "Arabic and English".

**2N.** [What MySide knows about a person, and the page that it makes of it](personal-memory.md), with the [demonstration](../demo/README.md).

## A page in six views, rules that last, and the search copy

2027-01-01, task 2P (MS-D02-11), on top of 2N. **Not merged or deployed. No provider was called.** [How it works](personal-memory.md).

- **A month is complete only if somebody says so.** 2N took the last record and the clock for it, and called a target missed that could still be reached. That is corrected: without the person's word a result is "so far".
- New to remember: targets for a named or the latest complete period, limits for single records, what somebody calls a column, default views, and answers to watch. A form does the same without words and without a model.
- "Just this time", another target or limit to try, and the records behind a number store nothing. What changed since the earlier file is calculated from both versions, and never mixed up with the change since the month before.
- The model's tool `remember` got the same words. A column, amount, month or name that the person has not said is dropped, and so is its own opinion that a month is complete.
- The [search copy](../contracts.md#search-copy-of-memory) exists behind consent and optional settings. Searching gets only words that stand in the person's own conditions.
- With a real model and a real index: nothing yet. [Parts 11 to 13](../api/live-verification.md#11-what-matters-to-a-person-and-speech-in-a-chosen-language) of the live checks.

## Long sentences, orders by name, and nothing lost in silence

2027-01-01 (MS-D02-11), on top of `3fa37e9`. **Not merged or deployed.** Found while the demonstration was filmed with the real Gemini (`gemini-3.5-flash-lite`).

| What was seen                                                           | Root cause                                                                                                                                                                                                                                                                                                                                                 | Now                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Show me clear ranked charts" was taken for "forget my charts"          | The rule looked for the word "clear" anywhere, and then for any word like "charts". "Drop", "reset", "remove" and "delete" had the same flaw                                                                                                                                                                                                               | Forgetting is a request that begins with such a word and has one of its objects at the end. A model cannot offer it without words for it, and "everything" only if somebody says so                                                                                                                                           |
| "Keep full batches first" put another batch first                       | The model had to choose "asc" or "desc", and for how full a batch is, "asc" means the fullest first. It also chose the earliest first, which is another wish                                                                                                                                                                                               | [Every order has a name](../../apps/api/src/modules/agent/model-names.ts) that says what comes first, such as `fullest_first`. An order that goes against the words is refused (`order_ignored`)                                                                                                                              |
| All of a long sentence was understood in 45 of 83 tries                 | Counted on the 83 recorded answers: nothing was cut on the way in, no answer was unreadable, and the app dropped one part. **The model left out 54 parts itself.** Its form invited that: 13 fields that were all optional, room for one target and one rule, and no question about what is missing. The app then showed the rest as if it were everything | The model goes through the text and gives [one part for each thing](../../apps/api/src/modules/focus/for-model.ts) with the person's words. Code looks whether every thought is there, and whether a quoted sentence names more than was understood. It asks once more for what is missing, and what is still missing is told |
| Things that nobody had said, 38 times in these tries                    | The model concluded from a target that its column matters most                                                                                                                                                                                                                                                                                             | A target is no priority                                                                                                                                                                                                                                                                                                       |
| Two questions were declined although they have answers, in one try each | The model named an amount where the column of days belongs, or asked for the months of a text. The refusal did not say what was wrong, so it gave up                                                                                                                                                                                                       | With one column of days there is nothing else that it can be. Only days have months. The refusal names the column and what it cannot do                                                                                                                                                                                       |

The rules without a model had the same silence. In 24,000 sentences made of parts whose meaning is known, they passed over something in 6,271, where at best a note said that not all was understood, and read something wrongly in 1,122. Now it is 2 and 0. "My target is 2,000 EGP" was not read at all, because it looked like a year.

Google advises to leave temperature and thinking of this model as they are, so both were left alone:
[Gemini 3.5 Flash](https://ai.google.dev/gemini-api/docs/generate-content/whats-new-gemini-3.5), [Flash-Lite](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/3-5-flash-lite).

**With the real Gemini, same day.** What each sentence means was written down before it was tried. 249 requests in all, 10 of them refused by Google for a moment and 15 lost to a bad connection.

| Sentences                                                 | Before                                             | After                                                                                                                                                                           |
| --------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The eight of the demonstration                            | 45 of 83 complete. Something was added 38 times    | 22 of 24 complete, the other two said what was missing. Nothing added. With the last form 8 of 8, in one request each                                                           |
| 28 in other words, in two languages                       | 7 of 28 complete, the others said nothing about it | In the last try of each: 21 complete, 6 said what was missing, and one was answered as a question. Some of them showed flaws that were then corrected, so this is no blind test |
| What comes first among batches and orders, seven requests | 4 of 7 right                                       | 7 of 7, and "Keep full batches first" in 5 of 5                                                                                                                                 |
| The five use cases through the whole app                  |                                                    | All sentences, questions and figures right, after the two questions above had been declined once                                                                                |

All 82 recorded answers, played again through the final code: 68 complete, and the other 14 say what is missing. That is no live result.

**Still open:** the model is a small one and answers a little differently each time. A card can still miss something, and then says so.

## Words in another language, and values without a telling name

2027-01-01, task 2J.2 (MS-D02-11). **Not merged or deployed.** No request went to a model or a provider. It closes two gaps that the section above had left open. No code can close them alone: it would need a
dictionary for every trade and language. The model understands the words, says in one field what it has understood, and the code decides what follows. What the model says can make a sum more doubtful, and never less.

**The new field `asked`** of an amount in a plan (`query-agent.ts`) says what the person's own words mean, in any language: `whole` is all that was sold, paid or worked, `for_one` is what one of something costs, and
`at_one_moment` is how much there was. It is not part of the plan that is kept or shown.

| They ask                                             | The plan                                        | What happens                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| "إجمالي سعر الساعة", and the table has English names | Adds up what was invoiced, with `for_one`       | The person is asked at once, with each meaning as a choice                                                     |
| The same                                             | The same, and `asked` is missing or another one | The model is told once. If it still does not say it, the person is asked. The amount is never simply shown     |
| "إجمالي السعر", which can mean everything            | Adds up what was paid, with `whole`             | The model is told once and can confirm it, because only a reader of the language can tell                      |
| "What is my total hourly rate?" in an Arabic table   | As in the first two lines                       | The same, also for Arabic in Latin letters. Words for a price are only a reason to ask the model what is meant |

**A table with one line for each thing in every period** (`regularPeriod` in `levels.ts`), such as a report for each month, holds either what came in, which adds up, or how much there was, which does not. The numbers are the
same in both, so the column gets the mark `repeats`. A sum over several of its periods needs `asked`. With `at_one_moment` the person is asked as for a balance: the last period, each period, the average, or everything
added up all the same. Without it, the model is told once and can confirm. If the model says `at_one_moment` about any other column, the records decide: a list with one line for each club still adds up.

**Large tables:** looking for balances took up to 16 seconds for 5,000 lines with 40 columns that hardly ever change, such as the answers of a survey, and the server answered nobody in that time. It now looks first at the lines where
something has changed, which takes about a quarter of a second, with the same results (`levels.test.ts`). The slowest made-up table still needs one to two seconds.

**What is shown without a question** has no sum over several periods of such a column. It has the sum for each period and the averages, which are right for both. Tables with fewer than eight lines, or with something
new in every line, are shown as before.

**Checks:** `tests/datasets/other-language.test.ts`, with invented words among the names. 15 of 15 rules that were broken on purpose made a test fail. The replay of the 50 recorded replies gives the same verdicts as in task
2J.1, without a wrong answer, and all figures of the owner's file are still the same.

**What is still open:**

- **The real model has never seen `asked` and `repeats`.** Until it was tried, two things are unknown: how often it leaves the field out, which costs one more request, and whether it reads the words rightly. If it says `whole`
  twice for "سعر الساعة", the amount is shown, with the name of the column that was added up.
- The same words in a third language, such as a German table and an English question, are only found if the model says `for_one` by itself.

## MS-D02-08 — Spoken answers about tables

Step 1 is done: `apps/api/src/modules/speech` words a calculated answer in English and Egyptian Arabic, without a model or a provider. Nothing
calls it. What it says, and the proposal for API and Web, is in [spoken answers](spoken-summaries.md). MS-D02-07, the engine, is in PR #57.

**There is no voice yet:** no text-to-speech, route, player or audio exists, and no provider was called.

The first policy for providers is decided: [public fields only](spoken-summaries.md#what-a-provider-may-get).

Next: a review of the Arabic by a native speaker, a decision about the ID of an answer, then the voices.

## Verification evidence

| Date       | Check                                                                      | Result                                                                                                                                              |
| ---------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-27 | `npm run check`                                                            | Passed: 49 contract, 40 API and 52 web tests                                                                                                        |
| 2026-12-27 | The same, with `main` and PR #13                                           | Passed: 94 contract, 40 API and 52 web tests                                                                                                        |
| 2026-12-27 | 40,000 random cases, seed 7, one-off                                       | No lost cookies, unsafe alternatives or shortened exceptions                                                                                        |
| 2026-12-27 | `npm run check`, MS-D02-04                                                 | Passed: 49 contract, 189 API and 52 web tests                                                                                                       |
| 2026-12-27 | Live check, first run                                                      | 6 of 9 passed                                                                                                                                       |
| 2026-12-27 | Live check, second run                                                     | 7 of 9 passed, 2 failures of the provider                                                                                                           |
| 2026-12-27 | `npm run check`, with retries                                              | Passed: 49 contract, 218 API and 52 web tests                                                                                                       |
| 2026-12-27 | Live check, third run                                                      | 9 of 9 passed                                                                                                                                       |
| 2026-12-27 | `npm run check`, with `main` merged                                        | Passed in a copy: 49 contract, 218 API and 58 web tests                                                                                             |
| 2026-12-27 | `npm run check`, MS-D02-05                                                 | Passed: 49 contract, 276 API and 58 web tests                                                                                                       |
| 2026-12-27 | The same, with the check of memory                                         | Passed: 49 contract, 291 API and 58 web tests                                                                                                       |
| 2026-12-27 | Live check of memory, first run                                            | 8 of 12 passed, no failure of the provider                                                                                                          |
| 2026-12-27 | `npm run check`, after its corrections                                     | Passed: 49 contract, 329 API and 58 web tests                                                                                                       |
| 2026-12-27 | Live check of memory, 4 scenarios                                          | 3 of 4 passed                                                                                                                                       |
| 2026-12-27 | `npm run check`, with conditions                                           | Passed: 49 contract, 360 API and 58 web tests                                                                                                       |
| 2026-12-27 | Live check of memory, all 13 scenarios                                     | 13 of 13 passed, but see the defect it missed, above                                                                                                |
| 2026-12-27 | Live check of memory, 5 scenarios                                          | 5 of 5 passed                                                                                                                                       |
| 2026-12-27 | `npm run check`, MS-D02-06                                                 | Passed: 49 contract, 397 API and 58 web tests                                                                                                       |
| 2026-12-27 | Evaluation of the agent, live, all 34                                      | 32 of 34 passed                                                                                                                                     |
| 2026-12-27 | `npm run check`, after its corrections                                     | Passed: 49 contract, 472 API and 58 web tests                                                                                                       |
| 2026-12-27 | Evaluation of the agent, live, all 44                                      | 40 of 44 passed                                                                                                                                     |
| 2026-12-27 | The steps of `npm run check`, with changes to views                        | Passed: 49 contract, 513 API and 58 web tests                                                                                                       |
| 2026-12-27 | Evaluation of the agent, live, all 44 again                                | 43 of 44 passed                                                                                                                                     |
| 2026-12-27 | Live check of memory, all 13 scenarios again                               | 12 of 13 passed                                                                                                                                     |
| 2026-12-27 | The steps of `npm run check`, with orders to remember                      | Passed: 49 contract, 550 API and 58 web tests                                                                                                       |
| 2026-12-27 | Evaluation of the agent, live, all 44, last                                | 43 of 44 passed                                                                                                                                     |
| 2026-12-27 | `npm run check`, with preferences for a situation                          | Passed: 49 contract, 559 API and 58 web tests                                                                                                       |
| 2026-12-27 | Its steps without the format check, in a copy on `main` with #35           | Passed: 147 contract, 853 API and 70 web tests, 1 skipped outside Linux                                                                             |
| 2026-12-28 | Evaluation of the agent, live, all 44, with every correction               | 44 of 44 passed, 59 requests                                                                                                                        |
| 2026-12-28 | Live check of memory, all 13 scenarios, with every correction              | 13 of 13 passed, 22 requests                                                                                                                        |
| 2026-12-28 | The same steps in a copy on `main` with #38                                | Passed: 147 contract, 865 API and 76 web tests, 1 skipped outside Linux                                                                             |
| 2026-12-28 | `npm run check`, with sizes, denials and limits                            | Passed: 147 contract, 1055 API, 76 web tests, 1 skipped outside Linux                                                                               |
| 2026-12-28 | Its steps in a copy on `main` at `e00c55a`                                 | Passed: 159 contract, 1214 API, 87 web tests, 1 skipped outside Linux                                                                               |
| 2026-12-28 | 19 rules of spoken answers broken on purpose                               | Each made a test fail. One did only after a test was added                                                                                          |
| 2026-12-28 | `npm run check`, MS-D02-08 step 1                                          | Passed: 180 contract, 761 API and 76 web tests, 1 skipped outside Linux                                                                             |
| 2026-12-28 | 935 results of the tests of the engine in #57, each said in both languages | 934 fit the contract of #47 at `a004ce9`. Their 3,736 texts have no hidden value, withheld group, or number, unit or currency that the answer lacks |
| 2026-12-28 | The same step on #47 at `a004ce9`, in a copy                               | One test fails: it uses the units "$" and "<b>", which this contract refuses                                                                        |
| 2026-12-28 | After the fixes: 12 rules of contacts and disclosure broken on purpose     | Each made a test fail                                                                                                                               |
| 2026-12-28 | After the fixes: the same 935 results                                      | No finding, and every text is the same as before                                                                                                    |
| 2026-12-28 | After the fixes: `npm run check`                                           | Passed: 180 contract, 768 API and 76 web tests, 1 skipped. The first run failed in a sign-in test, by the chance that #51 removes on `main`         |
| 2026-12-28 | After the fixes: `npm run check` on #47 at `5a986e0`, in a copy            | Passed: 251 contract, 888 API and 87 web tests, 1 skipped                                                                                           |
| 2026-12-28 | `npm run check`, MS-D02-07 step 1                                          | Passed: 147 contract, 797 API and 76 web tests, 1 skipped outside Linux                                                                             |
| 2026-12-28 | Ten rules of the engine broken on purpose                                  | Each made a test fail. Rounding did only after a test was added                                                                                     |
| 2026-12-28 | Live check of tables, first two requests                                   | Both refused by the provider: too many limits in the declaration. Corrected                                                                         |
| 2026-12-28 | Live check of tables, 31 scenarios                                         | 9 passed, 1 stopped by the daily quota, 21 not run                                                                                                  |
| 2026-12-28 | Nine rules of the agent broken on purpose                                  | Each made a test fail                                                                                                                               |
| 2026-12-28 | Ten rules about privacy broken on purpose                                  | Each made a test fail. One did only after a test was corrected                                                                                      |
| 2026-12-28 | Live check of tables, all 34 scenarios                                     | 28 passed, 6 wrong answers, no failure of the provider                                                                                              |
| 2026-12-28 | Live check of tables, 14 after corrections                                 | 14 passed                                                                                                                                           |
| 2026-12-28 | Live check of the two tables kept back, once                               | 15 of 15 passed                                                                                                                                     |
| 2026-12-28 | Six new rules of the agent and engine broken on purpose                    | Each made a test fail                                                                                                                               |
| 2026-12-28 | `npm run check`, MS-D02-07 with the agent                                  | Passed: 147 contract, 915 API and 76 web tests, 1 skipped outside Linux                                                                             |
| 2026-12-28 | The same, merged with `main` at `d112e3f`                                  | Passed in a copy: 147 contract, 947 API and 76 web tests                                                                                            |
| 2026-12-28 | Results of the engine tests against the contract of #47                    | 973 of 974 fit. The other has the unit "1/EGP". "$" was tried apart and does not fit either                                                         |
| 2026-12-28 | Answers of the live runs against the same contract                         | All 43 fit                                                                                                                                          |
| 2026-12-28 | The two units above corrected, engine and agent tests                      | 260 passed. 12 of the new ones failed before the corrections                                                                                        |
| 2026-12-28 | Results of these tests against #47 at `5a986e0`                            | All 1,001 fit, and so do 49,188 results of a sweep over columns of money                                                                            |
| 2026-12-28 | With `main` at `e00c55a`, #47, #48 and #49, connected                      | Passed in a copy: 251 contract, 1,165 API and 102 web tests, 1 skipped                                                                              |

`npm run test:e2e` matters since the app on `main` uses this agent. In the copy with `main`, 94 of 102 browser tests passed. The
other 8 were four tests of `memory.spec.ts`, each run in two ways, whose scripted model still made calls in the old format. With
those calls updated and the expectations unchanged, all 104 browser tests passed on 2026-12-28, on `main` with #38. This update came with the merge of `main`, because the file was only there.

`npm run test:e2e` was not run: nothing in the app calls this code.

**Next:** agreement of API and Web on the proposed contract, then routes, storage and pages.

`npm run test:e2e` was not run on this branch, because nothing in the app calls this code. In the last copy above, all 194 browser tests passed
in two runs with Chromium build 1223, because the build that Playwright expects was not installed.

## Decisions

- 2026-12-27: PR #7 is adapted, not replaced.
- 2026-12-27: the agent is a small typed loop, to be connected to Gemini with the official `@google/genai` SDK.
  LangGraph.js and the Vercel AI SDK were considered. The loop, validation and approval already exist here:
  approval is a stored preview and a separate request, so nothing has to be paused or resumed. LangGraph would
  add a graph runtime and a checkpointer for that, and the AI SDK a second tool and schema layer.
- 2026-12-27: `gemini-3.5-flash-lite` is the default model and `gemini-3.8-flash` the one to compare it with.
  Google documents both as stable, with function calling.
- 2026-12-27: preferences are read from the authoritative records, and search only ranks those with a situation. An
  index alone could return old or foreign entries, and most people will have too few for it to matter.
- Open: the team has not yet recorded its decision on the provider, or who holds the account and pays.

## Situations, insights and who made the difference

2027-01-01 (MS-D02-11), on top of `9e5d67f`. **Not merged or deployed.**

- **Situations:** "when I present to the board, use charts and short answers" holds only then, and is [found in other words](personal-memory.md#situations) with the real index of Pinecone, if the person has allowed it. What was measured, and what leaves the server, stands there.
- **What is worth a closer look:** [one thing that the first sentence does not say](personal-memory.md#what-is-worth-a-closer-look), with its reason and a question that leads into it. Before, the agent repeated the first sentence of the page.
- **Who made the difference:** "Which source contributed most to the change?" was answered with the total. Now the answer begins with the line that made the difference and what went against it, in writing, in speech and for whoever likes short answers.
- **Where exceptions come together:** how often it is so in a line, and how many of all of them are there, are two numbers now. An answer speaks of a rate only if at least five known values are behind it, and behind the others.
- The next questions lead into the line that an answer names, begin with what the person looks at, and leave out what was just answered.
- A waterfall and a grid: [the design](../web/design-system.md#layout).
- **A second period that nobody named:** for "Compare the average delay by shift in December" Gemini put November beside it in 3 of 5 recorded answers, and the agent asked which periods were meant. Now the code leaves it out if the person compares something else. Who speaks of a change, or of what it is compared with, is still asked.
- **A total divided by itself:** for "How many passengers travelled in December compared with November?" Gemini once divided the passengers by the number of passengers, and a hundred right but useless lines were shown. Now such a division is left out. If the person may have asked for another one, the model is told.
- The consent for the search by meaning stands on "What I remember" for everybody. Before, only members of a team found it there.

None of this asks a model, so that each has the same result every time. All parts of `npm run check` passed on Windows: 268 contract, 3,967 API (1 more is for Linux only) and 253 web tests, format, lint, types and builds. So did all 500 browser tests in the pinned Chromium.

## MS-D02-08 step 3A — Voice intelligence

On `feature/ms-d02-08-voice-intelligence`, from `main` at `2b3ab74`. Spoken previews in English and Egyptian Arabic, the voices, the rule for what may leave the
server, and the interface for providers: [voice intelligence](voice-intelligence.md). Nothing calls it, no provider was asked, and there is no sound in the app.
Spoken answers about datasets stay in PR #60.

| Check, 2026-12-28                            | Result                                                                                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run check`                              | Passed: 159 contract, 918 API and 87 web tests, 1 skipped outside Linux                                                                                                              |
| The tests of this module                     | 71 passed, all offline with fake providers                                                                                                                                           |
| 22 rules of the module broken on purpose     | Each made a test fail. Two did only after a test was added or corrected                                                                                                              |
| With #39, #57, #60 and #47 to #49, in a copy | Types of the API, 251 contract and 1,654 API tests passed, before the last change of the Arabic wording. 20 of the 22 summaries of #60 can be spoken, 2 in English have Arabic names |

`npm run test:e2e` was not run: nothing in the app calls this code.

**Next:** who owns the adapters for Deepgram and Gemini, the contracts for the route and the preferences, and hearing the sentences in each voice. The Arabic was polished after a review in writing.
