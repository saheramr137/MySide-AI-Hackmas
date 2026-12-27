# AI and simulation progress

**Next:** integrate MS-D02-02 and MS-D02-03, then MS-D02-04, which needs a team decision on the model
provider. MS-D02-01 is in PR #13.

| Task      | Status   | Branch                                                |
| --------- | -------- | ----------------------------------------------------- |
| MS-D02-01 | Planned  |                                                       |
| MS-D02-02 | Verified | `feature/ms-d02-03-simulation-fixes`, on top of PR #7 |
| MS-D02-03 | Verified | `feature/ms-d02-03-simulation-fixes`, on top of PR #7 |
| MS-D02-04 | Planned  |                                                       |
| MS-D02-05 | Planned  |                                                       |
| MS-D02-06 | Planned  |                                                       |

## Useful starting points

- Fixtures: `packages/contracts/src/fixtures`. Contract conventions: [contracts](../contracts.md).
- Expected results to compare with: `previews.ts` in the fixtures. They are written by hand, not computed.
- The browser never allocates or simulates; it shows the `AssessedView` it receives.
- Memory contracts of MS-D02-05: [proposed](../contracts.md#proposed-personal-memory), on
  `feature/ms-d02-05-memory-contracts`. They wait for the agreement of the API and Web areas. The agent is in PR #33.
  `npm run check` passed on 2026-12-27: 102 contract, 40 API and 58 web tests. Merged in a copy with #33, #29 and #16, 627 API
  and 66 web tests passed.

## MS-D02-02 and MS-D02-03 — Allocation and simulation

PR #7 was reviewed and adapted on 2026-12-27; its structure is kept. Verified here, but not on `main` yet. The
contracts stay **Baseline**: no consumer has approved them.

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

### Needed from the API area

`readSituation` passes `ovenCapacity: null` in PRs #8, #9 and #11. Until it passes the confirmed capacity,
`exceeds_oven_capacity` can never be reported in the running app.

## Verification evidence

| Date       | Check                                | Result                                                       |
| ---------- | ------------------------------------ | ------------------------------------------------------------ |
| 2026-12-27 | `npm run check`                      | Passed: 49 contract, 40 API and 52 web tests                 |
| 2026-12-27 | The same, with `main` and PR #13     | Passed: 94 contract, 40 API and 52 web tests                 |
| 2026-12-27 | 40,000 random cases, seed 7, one-off | No lost cookies, unsafe alternatives or shortened exceptions |

`npm run test:e2e` was not run: nothing in the app calls this code on this branch.

## Decisions

- 2026-12-27: PR #7 is adapted, not replaced.
