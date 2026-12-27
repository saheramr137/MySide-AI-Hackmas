# AI and simulation progress

**Next:** open the PR for MS-D02-04, then connect the agent with the API area. MS-D02-01 is in PR #13, which is
still open.

| Task      | Status      | Branch                                |
| --------- | ----------- | ------------------------------------- |
| MS-D02-01 | Planned     |                                       |
| MS-D02-02 | Verified    | `main`, PR #14                        |
| MS-D02-03 | Verified    | `main`, PR #14                        |
| MS-D02-04 | In progress | `feature/ms-d02-04-agent-interpreter` |
| MS-D02-05 | Planned     |                                       |
| MS-D02-06 | Planned     |                                       |

## Useful starting points

- Fixtures: `packages/contracts/src/fixtures`. Contract conventions: [contracts](../contracts.md).
- Expected results to compare with: `previews.ts` in the fixtures. They are written by hand, not computed.
- The browser never allocates or simulates; it shows the `AssessedView` it receives.
- Memory contracts of MS-D02-05: [proposed](../contracts.md#proposed-personal-memory), on
  `feature/ms-d02-05-memory-contracts`. They wait for the agreement of the API and Web areas. The agent is in PR #33.
  `npm run check` passed on 2026-12-27: 102 contract, 40 API and 58 web tests. Merged in a copy with #33, #29 and #16, 627 API
  and 66 web tests passed.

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
  and asking for it again is refused.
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

## Verification evidence

| Date       | Check                                | Result                                                       |
| ---------- | ------------------------------------ | ------------------------------------------------------------ |
| 2026-12-27 | `npm run check`                      | Passed: 49 contract, 40 API and 52 web tests                 |
| 2026-12-27 | The same, with `main` and PR #13     | Passed: 94 contract, 40 API and 52 web tests                 |
| 2026-12-27 | 40,000 random cases, seed 7, one-off | No lost cookies, unsafe alternatives or shortened exceptions |
| 2026-12-27 | `npm run check`, MS-D02-04           | Passed: 49 contract, 189 API and 52 web tests                |
| 2026-12-27 | Live check, first run                | 6 of 9 passed                                                |
| 2026-12-27 | Live check, second run               | 7 of 9 passed, 2 failures of the provider                    |
| 2026-12-27 | `npm run check`, with retries        | Passed: 49 contract, 218 API and 52 web tests                |
| 2026-12-27 | Live check, third run                | 9 of 9 passed                                                |
| 2026-12-27 | `npm run check`, with `main` merged  | Passed in a copy: 49 contract, 218 API and 58 web tests      |

`npm run test:e2e` was not run: nothing in the app calls this code.

## Decisions

- 2026-12-27: PR #7 is adapted, not replaced.
- 2026-12-27: the agent is a small typed loop, to be connected to Gemini with the official `@google/genai` SDK.
  LangGraph.js and the Vercel AI SDK were considered. The loop, validation and approval already exist here:
  approval is a stored preview and a separate request, so nothing has to be paused or resumed. LangGraph would
  add a graph runtime and a checkpointer for that, and the AI SDK a second tool and schema layer.
- 2026-12-27: `gemini-3.5-flash-lite` is the default model and `gemini-3.8-flash` the one to compare it with.
  Google documents both as stable, with function calling.
- Open: the team has not yet recorded its decision on the provider, or who holds the account and pays.
