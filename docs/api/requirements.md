# Contest and provider requirements

Read from the linked official pages on 2026-12-27 for MS-D03-01. Nothing here has been tried with a live
account yet. Items the pages do not answer are listed under [unverified](#unverified) and
[open decisions](#open-decisions).

## Contest

Source: [Hack-mas 2026](https://fly.io/hackmas/).

- The project must be an agent that **runs on a Fly.io Sprite** and **uses at least one Sprites
  connector**. A connector keeps the service's key off the Sprite, so calling a provider directly with a
  key from our own environment does not meet this rule.
- It must be built during the contest, December 26 to January 1. Submissions close before midnight PST on
  Friday, January 1, 2027. One entry each.
- A submission needs a link to the code, a demo and a short description. The steps also ask for a public
  post with a short demo that tags @flydotio.
- Box, Pinecone, WorkOS and Deepgram offer partner prizes. The page gives no technical conditions for them.

## One Sprite, one SQLite file

| Requirement                         | Consequence for MySide                                                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A durable disk is the default       | It survives stops, restarts and host moves, so one Sprite can hold the app and its database. An ephemeral disk is lost at a cold stop: never use one ([disks][disks])         |
| A service listens on `0.0.0.0`      | Set `HOST=0.0.0.0` and register `npm start` with the same port. The service restarts when the Sprite wakes ([services][services])                                             |
| A URL is private until made public  | A private URL admits only the Fly.io organization. A public demonstration needs the URL opened, and therefore real sign-in ([services][services])                             |
| A Sprite sleeps when idle           | 30 seconds by default; a request wakes it ([overview][sprites]). Timers cannot be relied on while it sleeps                                                                   |
| A checkpoint covers the whole disk  | Restoring one rewinds the database too, and a fork gets its own copy ([checkpoints][checkpoints]). Useful to reset a demonstration, unsafe as a rehearsal beside live changes |
| WAL needs one host and a local disk | All processes that use the file must be on the same machine ([SQLite][wal]). Run one application Sprite, not several sharing a file                                           |

`node:sqlite` in Node.js 24 is a [release candidate][node-sqlite], not yet stable. It needs no native
package. `better-sqlite3` 13 is stable and includes binaries for Windows and Linux x64, at the cost of a
dependency. Both open the same file format, so this choice can be changed later.

## Connectors

Source: [connectors][connectors]. The available services are in the [catalog][catalog].

- A Sprite calls `http://sprite.internal/v1/gateway/<provider>/<connection_id>/<path>`, and the gateway adds
  the key. On Sprites 1 the address differs.
- Access is denied by default. A policy must name which Sprites may use the connector, and may limit paths.
- The gateway works only from a Sprite. Local development needs a fake, or a provider key in `.env`.
- An API that is not in the catalog can use a Custom API connector if it accepts a token.

## Providers

| Provider | Connector in the catalog        | Requirement                                                                                                                                                                                                                                        |
| -------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deepgram | Yes, own key. Prerecorded audio | `nova-3` accepts English and Egyptian Arabic, `ar-EG` ([models][dg-models]). Files up to 2 GB and 10 minutes of processing ([limits][dg-limits]), so our own limits must be much lower                                                             |
| WorkOS   | Not seen                        | `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, a 32-character `WORKOS_COOKIE_PASSWORD`, and redirect, sign-in and sign-out addresses set in its dashboard ([Node.js guide][workos-node]). The access token is checked on every request ([sessions][workos]) |
| Pinecone | Yes, own key                    | One namespace per tenant isolates data ([multitenancy][pinecone]): use one per person, for the optional search copy only                                                                                                                           |
| Box      | Yes, OAuth                      | The connector reads, downloads and uploads files. Without it, client credentials need an administrator to authorize the app ([guide][box])                                                                                                         |

The catalog also lists connectors for model providers, including OpenRouter, OpenAI and Anthropic.

## Recommendations

These are proposals from the API area, not requirements.

- **Use the Deepgram connector for transcription.** It meets the connector rule with a feature that is
  already planned, and needs no decision about Box or Pinecone. A model provider's connector would work too.
- Create the Sprite early with a health check only, because the contest rules cannot be met without it.

## Unverified

- The Node.js version on the default Sprite image. The project needs 24.14 or later.
- Size and time limits of the gateway for an audio upload.
- Extra conditions in the daily challenges or for partner prizes.
- SQLite speed and locking on a Sprite's disk.

## Open decisions

| Decision                                                    | Who           | Needed for  |
| ----------------------------------------------------------- | ------------- | ----------- |
| Which connector the submission depends on                   | Team          | MS-D03-04   |
| Fly.io organization, and who approves its cost              | Project owner | MS-D03-05   |
| WorkOS and Deepgram accounts                                | Project owner | MS-D03-02   |
| Box import, report export, Pinecone adapter, model provider | Team          | [List][own] |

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
