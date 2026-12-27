# AI and simulation progress

**Next:** MS-D02-02, allocation. Draft PR #7 already proposes it together with MS-D02-03, so first decide
whether to accept, change or replace that work. MS-D02-01 needs only the approvals listed below.

| Task      | Status      | Branch                               |
| --------- | ----------- | ------------------------------------ |
| MS-D02-01 | Implemented | `feature/ms-d02-01-confirm-viewspec` |
| MS-D02-02 | Planned     |                                      |
| MS-D02-03 | Planned     |                                      |
| MS-D02-04 | Planned     |                                      |
| MS-D02-05 | Planned     |                                      |
| MS-D02-06 | Planned     |                                      |

## Useful starting points

- Fixtures: `packages/contracts/src/fixtures`. Contract conventions: [contracts](../contracts.md).
- Expected results to compare with: `previews.ts` in the fixtures. They are written by hand, not computed.
- The browser never allocates or simulates; it shows the `AssessedView` it receives.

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

## Verification evidence

| Date       | Check                       | Result                                                    |
| ---------- | --------------------------- | --------------------------------------------------------- |
| 2026-12-27 | `npm run check`, before     | Passed on `1fb5858`: 49 contract, 12 API and 52 web tests |
| 2026-12-27 | `npm run check`, afterwards | Passed: 94 contract, 12 API and 52 web tests              |

`npm run test:e2e` was not run: only contract tests and this file changed.

## Decisions

- 2026-12-27: the ViewSpec on `main` is the canonical one. An earlier separate implementation is not
  ported, and no second view schema is introduced.

## Open points

- Web and API agreement to approve ViewSpec, recorded in its PR.
- The model provider, which is a team decision, before structured output can be demonstrated.
