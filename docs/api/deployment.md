# Running MySide on a Sprite

Checked against the Fly.io documentation on 2026-12-27. The app, the Gemini connector and WorkOS sign-in have run on a private
Sprite ([evidence](progress.md#verification-evidence)). **Deepgram has not been used with real speech:** it was tried locally in
production mode, with a stand-in. Replace `my-org`, `myside` and `<...>`.

One durable Sprite runs one Node.js process, which serves the web app and the API and keeps its SQLite file on the
Sprite's disk. The [contest](https://fly.io/hackmas/) also needs a Sprites connector: the agent uses the
one for Gemini, and transcription can use the one for Deepgram.

## Needed first

| What                                          | Who provides it | Notes                                                                                                                 |
| --------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------- |
| Fly.io organization, `flyctl` 0.5.34 or later | Project owner   | The owner approves any cost first                                                                                     |
| Gemini API key                                | Project owner   | Entered in the Fly.io dashboard only, never on the Sprite or in this project. A project without billing keeps it free |
| Deepgram API key                              | Project owner   | Entered in the Fly.io dashboard only, never on the Sprite or in this project                                          |
| WorkOS application, organization and roles    | Project owner   | Demo accounts do not work on a public address                                                                         |

Recordings are sent with `mip_opt_out=true`, which keeps them out of Deepgram's training and
[can change the price](https://developers.deepgram.com/docs/the-deepgram-model-improvement-partnership-program).

## Install

```sh
fly sprites create -o my-org myside --skip-console   # a durable disk is the default: never use an ephemeral one
fly sprites console -o my-org -s myside
```

On the Sprite, the project needs Node.js 24.14 or later, but below 25. Check it, and install that version first if it
differs:

```sh
node --version
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git ~/myside && cd ~/myside
npm ci && npm run build
```

## Connect Gemini

1. In the Fly.io dashboard: **Connectors**, **Add connection**, Google Gemini, and enter the key there.
2. Turn off **Allow all sprites**, and give access to the name prefix `myside`. A new connector refuses every Sprite until this
   is done.
3. On the Sprite, find its address, which is `connector.gateway_base_url`. `match` must be `connected`:

```sh
sprite-env connectors find gemini
```

The agent's code is the same with and without the connector. These variables decide where its requests go:

| Variable                   | Through the connector, on the Sprite                        | Direct, on a developer's machine |
| -------------------------- | ----------------------------------------------------------- | -------------------------------- |
| `GOOGLE_GEMINI_BASE_URL`   | The address found above, without `/v1beta`                  | Not set: Google's own address    |
| `GOOGLE_GENAI_API_VERSION` | `v1beta`. The SDK's default, `v1`, has not been tried there | Not set                          |
| `GEMINI_API_KEY`           | `placeholder`. The gateway adds the real key                | The real key                     |

Only requests through the connector count for the contest. Google's SDK reads the first two variables itself, so the server
does not check them: **if the address is missing, requests go straight to Google** and fail, because the placeholder is no key.

## Connect Deepgram

1. In the Fly.io dashboard: **Connectors**, **Add connection**, Deepgram, and enter the key there.
2. Give access to the name prefix `myside`. A new connector refuses every Sprite until this is done.
3. If you use the connectors API, also limit it to the path `/v1/listen`.
4. On the Sprite, find its address, which is `connector.gateway_base_url`:

```sh
sprite-env connectors find deepgram
```

`match` must be `connected`. The server adds `/v1/listen` to that address and sends no key.

## Configure WorkOS

In the WorkOS dashboard, where `<APP_URL>` is the Sprite's address, such as `https://myside-b35zb.sprites.app`:

1. **Redirects:** redirect address `<APP_URL>/api/session/callback`, sign-in address `<APP_URL>/api/session/sign-in`,
   default sign-out address `<APP_URL>`.
2. **Roles:** `owner` and `baker`, created for the environment and not inside an organization, where WorkOS adds a prefix to the name.
   Nobody with another role gets in, including the default `member`.
3. **Organization:** create one, and add each person to it with one of those roles.
4. **Sessions:** a short access token duration. A session ended in the dashboard, or a changed role, takes effect
   here when the token expires, as [WorkOS describes](https://workos.com/docs/authkit/sessions).

## Configure and start

Create `~/myside/.env` on the Sprite, readable only by its user. Names and meanings: [.env.example](../../.env.example).

```sh
umask 077 && cp .env.example .env && nano .env
```

| Variable                                             | Value                                                                                  |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `HOST`, `PORT`                                       | `0.0.0.0` and `8080`                                                                   |
| `DATABASE_PATH`                                      | `/home/sprite/myside-data/myside.db`, outside the code                                 |
| `APP_URL`, and the four `WORKOS_` variables          | All five, or the server does not start                                                 |
| `GEMINI_API_KEY`                                     | `placeholder`. Without it, only set phrases are understood. `GEMINI_MODEL` is optional |
| `GOOGLE_GEMINI_BASE_URL`, `GOOGLE_GENAI_API_VERSION` | As above, for the connector                                                            |
| `DEEPGRAM_CONNECTOR_URL`                             | The address found above. Leave `DEEPGRAM_API_KEY` empty                                |

`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` makes a `WORKOS_COOKIE_PASSWORD`.

```sh
sprite-env service register http --port 8080 --protocol http --cwd "$HOME/myside" \
  --env NODE_ENV=production -- \
  node --env-file=.env --disable-warning=ExperimentalWarning apps/api/dist/server.js
sprite-env service status http
```

Node.js is started directly, not through npm, so that the signal to stop reaches the server.

Secrets belong in the file, never in `--env`: `sprite-env services list` prints those values. After a change to the file, restart the
service. The file may also be outside the code, such as `--env-file=/home/sprite/myside-data/workos.env`, so that an update cannot
remove it.

While the address is private, a person first signs in to Fly.io, by default as an admin of the organization, and then to WorkOS.

Starting creates the database, or upgrades it in one transaction. Opening the address to everyone is a separate
decision. From your own machine:

```sh
fly sprites config update -o my-org myside --url-auth public
```

## Verify

| Check                                                                                       | Expected                                                                                             |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `curl -s <APP_URL>/api/health`                                                              | `{"status":"ok"}`                                                                                    |
| `curl -s -o /dev/null -w '%{http_code}' <APP_URL>/api/orders`                               | `401`                                                                                                |
| `curl -s <APP_URL>/api/session/options`                                                     | `{"workos":true,"demoUsers":[]}`                                                                     |
| Sign in as an owner and, on a second device, as a baker                                     | Each sees their own name. An account without a role is refused                                       |
| Ask for a view in words that are not a set phrase                                           | A preview, and `Agent run` with counts only in the log. The connector's usage in Fly.io goes up      |
| Speak English and then Egyptian Arabic                                                      | Text that can be edited. The connector's usage in Fly.io goes up                                     |
| Say "I always prefer cards" in Tasks, choose Remember, restart, sign in again               | The settings still show it. Ask for a view of the tasks without a layout: cards. "Forget" removes it |
| Complete a tray, then `sprite-env service restart http`, then stop the Sprite with `--cold` | Sarah 4/4 and John 2/10 are still there after each                                                   |
| `sprite-env service logs http`                                                              | No key, token, email address or transcript                                                           |

To test the Deepgram connector without the app, with your own synthetic recording:

```sh
curl -sS "$DEEPGRAM_CONNECTOR_URL/v1/listen?model=nova-3&language=multi" \
  -H "Content-Type: audio/webm" --data-binary @synthetic.webm
```

A 403 means the connector's policy does not include this Sprite. A 401 or 404 means the address is wrong or the call
did not come from a Sprite ([common errors](https://docs.fly.io/sprites/concepts/connectors)).

## Operate

- **Reset the demonstration,** also while the server runs: an owner does it in the settings, or `npm run reset -w @myside/api`. Orders, tasks and everyone's views
  return to the start. Sign-ins and confirmed preferences stay.
- **Update:** make a checkpoint, then `git pull && npm ci && npm run build`, and restart the service.
- **Roll back:** if the database's version has not changed, check out the earlier commit, build and restart. Otherwise the
  older server refuses the newer file, so restore the checkpoint. **That also returns the database to that moment.**

  ```sh
  fly sprites checkpoint create -o my-org -s myside --comment "before update"
  ```

- **One Sprite only.** Two cannot share the file, and a fork gets its own copy.
- **Stopping:** the server finishes requests for up to five seconds. A Sprite ends a service by force after ten.
