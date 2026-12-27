# API and integrations progress

**Next:** MS-D03-01. Begin with the requirements check, because it can change the deployment plan.

| Task      | Status                                                                           | Branch                              |
| --------- | -------------------------------------------------------------------------------- | ----------------------------------- |
| MS-D03-01 | Planned                                                                          |                                     |
| MS-D03-02 | Planned                                                                          |                                     |
| MS-D03-03 | Planned                                                                          |                                     |
| MS-D03-04 | Planned                                                                          |                                     |
| MS-D03-05 | In progress: [deployment pipeline](pipeline.md), off and not yet run on a Sprite | `feature/ms-d03-05-deploy-pipeline` |
| MS-D03-06 | Planned                                                                          |                                     |

## Useful starting points

- `GET /api/orders` currently returns an in-memory fixture with no authentication, from
  `apps/api/src/modules/orders`. It is safe only because the data is synthetic.
- Request and response schemas for every planned endpoint, with rules and examples:
  [contracts](../contracts.md).
- Errors: `apps/api/src/middleware/errors.ts`. Environment: `apps/api/src/config/env.ts`.

## Verification evidence

None yet.

## Decisions

None yet.
