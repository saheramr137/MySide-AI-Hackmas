# Release plan for the candidate

How the [release candidate](INTEGRATION.md#pull-requests) reaches the Sprite `myside-api`, how it comes back, and what is not proved yet. The commands themselves are in
[deployment](api/deployment.md#update-a-running-sprite), and everything about the entry is in [submission](submission.md).

**State on 2027-01-01:** nothing of this has been done on the Sprite. Every step was rehearsed on a computer of the team with the deployed version `cf7b08f`, the candidate, and made-up files that were deleted
afterwards: [evidence](#what-was-rehearsed).

## Which way

| Way                                                                         | Judges and visitors get                                                           | What exists now                                          | Recommended                                                          |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------- |
| **A. Leave `cf7b08f` as it is,** and open the address                       | The earlier demonstration: orders, tasks, warnings, memory. No data, no listening | Stays                                                    | If there is no time to check the new version on the Sprite           |
| **B. The candidate on the same database,** registration closed              | A demonstration each, with eight example tables, orders, tasks and the voice      | Accounts, orders and memories stay. The file is upgraded | **Yes, for the contest**                                             |
| **C. The candidate with registration for anyone,** on a database of its own | The same, and a private workspace for whoever registers                           | The old file stays beside it and is not used             | Later. It is a change of two settings after B, and needs more checks |

**Sending the entry does not need B or C.** With A, use the texts of that version: `git show bbb848d:docs/submission.md`.

## Registration and the database with examples

The deployed file has example orders, tasks and made-up people. A server that lets people register **refuses such a file and changes nothing in it,** because strangers would otherwise share a place with these records. That
is a protection and stays. So for C:

1. Registration gets a file of its own, which the server makes when it starts: `DATABASE_PATH=/home/sprite/myside-data/accounts.db` with `WORKOS_SIGN_UP=open`. It begins without any example, order or account.
2. Members of the organization still sign in, with the role that WorkOS gives them, and find an empty team workspace. What they had is in the old file.
3. Demonstrations for visitors go on beside it, with their examples. They never use either file.
4. To go back, both settings get their earlier values, and the service restarts. Both files stay as they are.

**Moving records from the old file into the new one is not built and not needed for the contest:** the deployed file has only made-up orders, and what members saved are their views and memories. Whoever wants to keep those needs a reviewed
change of the data first. Nobody removes the examples by hand to get past the refusal.

Before C, the WorkOS dashboard needs what [registration for anyone](api/deployment.md#registration-for-anyone) lists, with the public address. Our WorkOS runs in its staging environment, which WorkOS does not mean for the public.

## Checklist for B

Each step needs the one before it. The project owner approves the steps in bold.

- [ ] **The candidate is committed, pushed and merged,** and CI has passed on exactly this commit
- [ ] Checkpoint, and a build beside the running version: [steps 1 and 2](api/deployment.md#update-a-running-sprite)
- [ ] A copy of the database, and the new version on another copy: steps 3 and 4. Expected: `{"status":"ok"}` and `"visitorDemo":true,"demoUsers":[]`
- [ ] `WORKOS_SIGN_UP` and `SPEECH_OUTPUT` are not set. Nothing else has to change in the settings
- [ ] **Switch:** step 5. Note the two names that it prints, `PREVIOUS` and `BACKUP`. The app is away for a few seconds
- [ ] The version of the database is 10, and the health is `ok`: [how to see it](api/deployment.md#upgrade-the-database)
- [ ] One question about Shipments in English and one in Arabic, one spoken, and the [demonstration](submission.md#demonstration-60-to-90-seconds-with-speech-and-shared-work) once from start to end. About ten requests to Gemini
- [ ] An owner with a real account signs in, and finds the orders and the saved view of before
- [ ] **Open the address,** and repeat the first step from a device that is not signed in to Fly.io

**Stop and go back** if the version or the health is not as expected, if an owner does not find their records, or if the agent fails twice in a row while Gemini still has quota.

## Going back

| When                                    | How                                                                                                                                                                                | What is lost                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Before step 5                           | Delete `~/myside-next`. The running version was never touched                                                                                                                      | Nothing                                       |
| After step 5                            | [To go back](api/deployment.md#update-a-running-sprite) with `DATA=restore` and the two names. **The copy is necessary:** `cf7b08f` refuses the upgraded file, and says so at once | What was saved since step 5. It is kept aside |
| After C                                 | The two settings back, and a restart                                                                                                                                               | Nothing. New accounts wait in their file      |
| The address must not be public any more | `fly sprites config update` with `--url-auth sprite`                                                                                                                               | Nothing                                       |
| The providers cost or answer too much   | `DAILY_REQUEST_LIMIT=0`, and a restart                                                                                                                                             | The agent and speech pause                    |

## What was rehearsed

2027-01-01, with both real programs, made-up WorkOS values, no provider, and a made-up file in the format of the deployed version with five people and their saved things:

| Step                                                                                            | Result                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The deployed version runs with the file, and a copy is made and checked                         | Works                                                                                                                                                                                                |
| The candidate runs with another copy                                                            | Works. The file itself keeps version 6                                                                                                                                                               |
| The candidate upgrades the file                                                                 | Version 10 in less than a second, with the same orders and no row less in any table. Rehearsed on 2027-01-01 from version 6 at once, from 6 through 9 to 10, and from 8, each with the real programs |
| A visitor's demonstration, before and after                                                     | Works. Afterwards it has the eight examples too                                                                                                                                                      |
| The deployed version with the upgraded file                                                     | Refuses to start. The records are unchanged                                                                                                                                                          |
| Registration, for anyone or by invitation, with that file                                       | Refuses to start. The records are unchanged                                                                                                                                                          |
| Registration for anyone with a file of its own, and a demonstration beside it                   | Works. The file has no example, order or account                                                                                                                                                     |
| Back to the earlier settings, and back to the deployed version with the copy                    | Works. Every order of before is there                                                                                                                                                                |
| Both versions with settings of the same shape as on the Sprite: connectors, Box, demonstrations | They start. Nothing was sent to anybody                                                                                                                                                              |

On `534e94d`, with version 8 of the database, all parts of `npm run check` passed: 268 contract tests, 3,481 API tests (1 is for Linux only), 199 web tests, format, lint, types and builds. So did all 446 browser tests, in the pinned Chromium on Windows, with
stand-ins for every provider. Everything but the browser tests also passed on Linux, with all 3,482 API tests, and CI passed on that commit.

On `d36ad40`, the candidate of now with version 10, they passed on Windows: 268 contract tests, 3,710 API tests and one more that is for Linux only, 223 web tests, and all 480 browser tests, again with stand-ins for every provider. **Neither CI nor Linux has seen it yet.**

With everything since then, the candidate of now, still with version 10, they passed on Windows on the evening of 2027-01-01: 268 contract tests, 3,967 API tests and one more that is for Linux only, 253 web tests, and all 500 browser tests. **Neither CI nor Linux has seen it yet.**

The commands of step 5 and of the way back run in tests with stand-ins for the Sprite's own commands. **They have not run on a Sprite.**

## Not proved yet, and only to be proved live

| What                                                                                                          | Last seen live                                                        |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| The candidate on the Sprite, with its connectors and its real database                                        | Never                                                                 |
| Pinecone on the Sprite. It is optional: without `PINECONE_INDEX` and `PINECONE_API_KEY` everything else works | From a computer on 2027-01-01, with the real index and made-up people |
| The agent's newest checks of plans (task 2J.2) with the real Gemini                                           | Never. Recorded answers were replayed, and that is no live result     |
| Speech to text in the candidate, in both languages, with a real microphone                                    | 2026-12-28, in an earlier version                                     |
| Any voice of Deepgram or Gemini reading aloud                                                                 | Never                                                                 |
| A voice of the person's device reading imported data, heard by a person                                       | Never                                                                 |
| Box with the candidate: [procedure](api/box-setup.md#2a-repeat-it-with-the-release-candidate)                 | 2026-12-28, in an earlier version                                     |
| Registration without an invitation over the public address                                                    | On a computer of the team on 2026-12-31, never on the Sprite          |
| A phone, a screen reader, Safari and Firefox                                                                  | Never                                                                 |
