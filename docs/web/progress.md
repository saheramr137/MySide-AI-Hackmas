# Web and workspace progress

**Next:** MS-D01-01.

| Task      | Status   | Branch |
| --------- | -------- | ------ |
| MS-00     | Verified | `main` |
| MS-D01-01 | Planned  |        |
| MS-D01-02 | Planned  |        |
| MS-D01-03 | Planned  |        |
| MS-D01-04 | Planned  |        |
| MS-D01-05 | Planned  |        |
| MS-D01-06 | Planned  |        |

## MS-00 — Engineering foundation

Verified 2026-12-27 on Windows 11 (Node.js 24.14.1), and on Linux in the `node:24-bookworm` Docker
image from a clean copy using `npm ci`.

| Check                                              | Windows | Linux  |
| -------------------------------------------------- | ------- | ------ |
| Formatting, lint, type checking                    | Passed  | Passed |
| Tests: contracts 7, API 12, web 5                  | Passed  | Passed |
| Production build                                   | Passed  | Passed |
| Browser smoke test: dev proxy and production build | Passed  | Passed |

This repository starts from a snapshot of the completed foundation. The earlier history and its
contributor record are kept in a private archive.

Open points:

- The team should review [unresolved ownership](../team-workflow.md#unresolved-ownership).
- Dark theme tokens exist, but nothing switches to them yet.

## Decisions

Architecture decisions are in [architecture](../architecture.md#decisions).
