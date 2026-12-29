# Contest and provider requirements

Read from the linked official pages on 2026-12-27 for MS-D03-01. What has been tried since then is under
[state of each requirement](#state-of-each-requirement). Questions that the pages do not answer are under
[unverified](#unverified) and [open decisions](#open-decisions).

## State of each requirement

On 2026-12-27, on a private Sprite, with an earlier version than the one on `main`.

| Requirement            | State                                                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Runs on a Sprite       | Verified. One Node.js 24.24.0 process serves the app, and the database survived a service restart and a cold stop                        |
| Uses a connector       | **Verified with Gemini.** The agent answered a real request through the connector, and the Sprite holds a placeholder instead of the key |
| Sign-in with WorkOS    | Configured with a staging account. The project owner reports signing in by hand and reaching the orders. Not tried with both roles       |
| Speech with Deepgram   | Configured as a connector only. **Transcription through the app with the real service is still to be verified**                          |
| Submission and address | Not done. The address is private, and opening it is the project owner's decision                                                         |

## Contest

Source: [Hack-mas 2026](https://fly.io/hackmas/).

- The project must be an agent that **runs on a Fly.io Sprite** and **uses at least one Sprites
  connector**. A connector keeps the service's key off the Sprite, so calling a provider directly with a
  key from our own environment does not meet this rule.
- It must be built during the contest, December 26 to January 1. Submissions close before midnight PST on
  Friday, January 1, 2027. Several entries are allowed.
- A submission needs a link to the code, a demo and a short description. The steps also ask for a public
  post with a short demo that tags @flydotio.
- The form asks for a public repository, a **public address** and the post: [submission checklist](../submission.md).
- Box, Pinecone, WorkOS and Deepgram offer partner prizes. The page gives no technical conditions for them.

## One Sprite, one SQLite file

| Requirement                         | Consequence for MySide                                                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A durable disk is the default       | It survives stops, restarts and host moves, so one Sprite can hold the app and its database. An ephemeral disk is lost at a cold stop: never use one ([disks][disks])         |
| A service listens on `0.0.0.0`      | Set `HOST=0.0.0.0` and register Node.js itself, not npm, with the same port. The service restarts when the Sprite wakes ([services][services])                                |
| A URL is private until made public  | By default, a private URL admits only admins of the Fly.io organization. A public demonstration needs the URL opened, and therefore real sign-in ([services][services])       |
| A Sprite sleeps when idle           | 30 seconds by default; a request wakes it ([overview][sprites]). Timers cannot be relied on while it sleeps                                                                   |
| A checkpoint covers the whole disk  | Restoring one rewinds the database too, and a fork gets its own copy ([checkpoints][checkpoints]). Useful to reset a demonstration, unsafe as a rehearsal beside live changes |
| WAL needs one host and a local disk | All processes that use the file must be on the same machine ([SQLite][wal]). Run one application Sprite, not several sharing a file                                           |

The app uses `node:sqlite`, which needs no native package. In Node.js 24 it is a [release candidate][node-sqlite],
not yet stable. `better-sqlite3` 13 is stable, at the cost of a dependency. Both open the same file format, so this
choice can be changed later.

## Connectors

Source: [connectors][connectors]. The available services are in the [catalog][catalog].

- A Sprite calls `http://sprite.internal/v1/gateway/<provider>/<connection_id>/<path>`, and the gateway adds
  the key. On Sprites 1 the address begins with `https://api.sprites.dev/v1/gateway` instead.
- Access is denied by default. A policy must name which Sprites may use the connector, and may limit paths.
- The gateway works only from a Sprite. Local development needs a fake, or a provider key in `.env`.
- An API that is not in the catalog can use a Custom API connector if it accepts a token.

## Providers

| Provider | Connector in the catalog        | Requirement                                                                                                                                                                                                                                                     |
| -------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deepgram | Yes, own key. Prerecorded audio | `nova-3` accepts English and Egyptian Arabic, `ar-EG` ([models][dg-models]). Files up to 2 GB and 10 minutes of processing ([limits][dg-limits]), so our own limits must be much lower                                                                          |
| Gemini   | Yes, own key                    | The address of the connector and API version `v1beta`, set as variables of the service. The SDK's default, `v1`, has not been tried there                                                                                                                       |
| WorkOS   | Not seen                        | `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, a `WORKOS_COOKIE_PASSWORD` of at least 32 characters, and redirect, sign-in and sign-out addresses set in its dashboard ([Node.js guide][workos-node]). The access token is checked on every request ([sessions][workos]) |
| Pinecone | Yes, own key                    | One namespace per tenant isolates data ([multitenancy][pinecone]): use one per person, for the optional search copy only                                                                                                                                        |
| Box      | Yes, OAuth                      | The connector reads, downloads and uploads files. Without it, client credentials need an administrator to authorize the app ([guide][box])                                                                                                                      |

## Recommendations

These are proposals from the API area, not requirements.

- **Rely on the Gemini connector for the connector rule.** It is the one that works in the app, and understanding
  requests is the center of the product. This replaces the earlier proposal to rely on Deepgram.
- Use the Deepgram connector for transcription as well. If it cannot be verified in time, people can still type.

## Unverified

- Transcription in English and Egyptian Arabic with the real service, and size and time limits of the gateway for an audio upload.
- Extra conditions in the daily challenges or for partner prizes.
- SQLite speed and locking on a Sprite's disk under load.

## Open decisions

| Decision                                                     | Who           | Needed for        |
| ------------------------------------------------------------ | ------------- | ----------------- |
| Confirming Gemini as the connector the submission depends on | Team          | The contest entry |
| When, and whether, the address is opened to visitors         | Project owner | The contest entry |
| Box import, report export, Pinecone adapter                  | Team          | [List][own]       |

[box]: https://developer.box.com/guides/authentication/client-credentials
[catalog]: https://fly.io/sprites/ecosystem/
[checkpoints]: https://docs.fly.io/sprites/concepts/checkpoints
[connectors]: https://docs.fly.io/sprites/concepts/connectors
[dg-limits]: https://developers.deepgram.com/docs/pre-recorded-audio
[dg-models]: https://developers.deepgram.com/docs/models-languages-overview
[disks]: https://docs.fly.io/sprites/sprites-2/disks
[node-sqlite]: https://nodejs.org/docs/latest-v24.x/api/sqlite.html
[own]: ../team-workflow.md#unresolved-ownership
[pinecone]: https://docs.pinecone.io/guides/index-data/implement-multitenancy
[services]: https://docs.fly.io/sprites/concepts/services
[sprites]: https://docs.fly.io/sprites
[wal]: https://sqlite.org/wal.html
[workos]: https://workos.com/docs/authkit/sessions
[workos-node]: https://workos.com/docs/authkit/vanilla/nodejs
