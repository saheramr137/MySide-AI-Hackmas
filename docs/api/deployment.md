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
2. **Roles:** `owner` and `baker`, and `personal` for people who only work with data of their own, created for the environment and not inside an organization, where WorkOS adds a prefix to the name.
   Nobody with another role gets in, including the default `member`.
3. **Organization:** create one, and add each person to it with one of those roles.
4. **Sessions:** a short access token duration. A session ended in the dashboard, or a changed role, takes effect
   here when the token expires, as [WorkOS describes](https://workos.com/docs/authkit/sessions).

## Configure and start

Create `~/myside/.env` on the Sprite, readable only by its user. Names and meanings: [.env.example](../../.env.example).

```sh
umask 077 && cp .env.example .env && nano .env
```

| Variable                                             | Value                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `HOST`, `PORT`                                       | `0.0.0.0` and `8080`                                                                       |
| `DATABASE_PATH`                                      | `/home/sprite/myside-data/myside.db`, outside the code                                     |
| `APP_URL`, and the four `WORKOS_` variables          | All five, or the server does not start                                                     |
| `GEMINI_API_KEY`                                     | `placeholder`. Without it, only set phrases are understood. `GEMINI_MODEL` is optional     |
| `GOOGLE_GEMINI_BASE_URL`, `GOOGLE_GENAI_API_VERSION` | As above, for the connector                                                                |
| `DEEPGRAM_CONNECTOR_URL`                             | The address found above. Leave `DEEPGRAM_API_KEY` empty                                    |
| `DAILY_REQUEST_LIMIT`                                | Optional: [limits](../contracts.md#limits). Choose it from the quota of the Gemini account |
| `VISITOR_DEMOS`                                      | Optional: [demonstrations without an account](#demonstrations-for-visitors)                |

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

Follow [live verification](live-verification.md), from the first `curl` to memory after a restart.

To test the Deepgram connector without the app, with your own synthetic recording:

```sh
curl -sS "$DEEPGRAM_CONNECTOR_URL/v1/listen?model=nova-3&language=multi" \
  -H "Content-Type: audio/webm" --data-binary @synthetic.webm
```

A 403 means the connector's policy does not include this Sprite. A 401 or 404 means the address is wrong or the call
did not come from a Sprite ([common errors](https://docs.fly.io/sprites/concepts/connectors)).

## Operate

- **Reset the demonstration,** also while the server runs: an owner does it in the settings, or `npm run reset -w @myside/api`. Orders and tasks return to the start for
  everyone. The app also returns the owner's own view of them, and the command only those of the demo accounts. Everybody else with a real account keeps theirs. Sign-ins, preferences, imported data and everything about it stay. **It is refused while there are imported orders,** because it would delete them.
- **Update, or go back:** [the next section](#update-a-running-sprite).
- **Stop all paid requests:** `DAILY_REQUEST_LIMIT=0` in the file, and restart. Everything but the agent and speech goes on.
- **One Sprite only.** Two cannot share the file, and a fork gets its own copy.
- **Stopping:** the server finishes requests for up to five seconds. A Sprite ends a service by force after ten.

## Demonstrations for visitors

Off unless `VISITOR_DEMOS` is set. On the private Sprite `myside-api` it has been on, with `200`, since 2026-12-28. The address header is set too, since `d112e3f`.

| Variable                   | Value                                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `VISITOR_DEMOS`            | How many can be open at once. `200` is proposed: one address can then not take them all, and they need at most 3.2 GB |
| `DEMO_MODEL_CALLS_PER_DAY` | Their share of the calls to Gemini. Defaults to 300 of the 450                                                        |
| `CLIENT_ADDRESS_HEADER`    | The header in which the Sprite's proxy names the visitor's address. `fly-client-ip` on a Sprite, as follows           |

**Which header: `fly-client-ip`.** Checked on 2026-12-28 on `myside-api`, through its private address, over HTTP/1.1 and
HTTP/2, from two IPv4 networks. Not checked: IPv6, and the address while it is public. **Repeat it when the address is opened,** and if Fly.io changes its proxy.

| Sent by the client                                                       | What the app receives                                                      |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Nothing                                                                  | `Fly-Client-IP` and `X-Forwarded-For` with the real address                |
| A made-up `Fly-Client-IP`, once or twice                                 | The real address only                                                      |
| A made-up `X-Forwarded-For`, one address or a list                       | The made-up ones first, and the real address always last                   |
| Made-up `X-Real-IP`, `True-Client-IP`, `CF-Connecting-IP`, `X-Client-IP` | **The made-up ones.** Never use these                                      |
| `Connection: close, fly-client-ip, x-forwarded-for, x-real-ip`           | **Neither header.** A client cannot write an address, but can leave it out |

So everyone without an address shares one, with its limit of 10. Versions before `d112e3f` do not do this: leave the variable empty there. A large event on one Wi-Fi also shares an address, and its
eleventh visitor in an hour is asked to wait.

**To stop them,** remove `VISITOR_DEMOS` and restart. Pages that are open say that the demo has ended. The files stay in `~/myside-data/demos`, and that directory
can be deleted.

## Update a running Sprite

The new version is built and tried beside the running one, on a copy of the data. The live database is touched only at the restart. These steps are
for an app in `~/myside`, whose data is in `~/myside-data`. The [pipeline](pipeline.md) does the same by itself, once it is set up.

**Done this way seven times on 2026-12-28:** from an unnamed build with version 4 of the database to `3974b3c` with version 6, from `4b8fc72` to `d75d408`, from there to `d112e3f`, from there to `afd7fff`, from there to `e00c55a`, from there to `ff1764d`, and from there to `cf7b08f`, all with version 6. Nothing was lost, and the app was away for
a few seconds. The way back was rehearsed on a developer's machine, and on the Sprite only as far as starting the version before on a copy of the backup.

| On the Sprite `myside-api`                                                                                             | What it is                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/myside`                                                                                                             | The live version, a Git clone at the deployed commit                                                                                              |
| `~/myside-ff1764d`, `~/myside-e00c55a`, `~/myside-afd7fff`, `~/myside-d112e3f`, `~/myside-d75d408`, `~/myside-4b8fc72` | The versions before it. They use the same version of the database                                                                                 |
| `~/myside-before`                                                                                                      | An older version, which needs version 4 of the database                                                                                           |
| `~/myside-data/myside.db`                                                                                              | The live data                                                                                                                                     |
| `~/myside-data/workos.env`                                                                                             | The variables for sign-in, `DEEPGRAM_CONNECTOR_URL`, `VISITOR_DEMOS`, `CLIENT_ADDRESS_HEADER` and the four for Box. The others are in the service |
| `~/myside-data/operations.db`                                                                                          | Calls to the providers, and which demonstrations are open. Can be lost without harm                                                               |
| `~/myside-data/demos`                                                                                                  | The records of open demonstrations                                                                                                                |
| `~/myside-data/backups`                                                                                                | Verified copies of the data from before the update, and the earlier `workos.env`                                                                  |
| Checkpoints `v1` to `v4`                                                                                               | Before the first version, before and after `3974b3c`, and `4b8fc72` with records reset                                                            |
| Checkpoints `v5` and `v6`                                                                                              | Before and after `d75d408`                                                                                                                        |
| Checkpoints `v9` and `v10`                                                                                             | Before and after `afd7fff`                                                                                                                        |
| Checkpoints `v7` and `v8`                                                                                              | Before and after `d112e3f`                                                                                                                        |
| Checkpoints `v11` and `v12`                                                                                            | Before and after `e00c55a`                                                                                                                        |
| Checkpoints `v13` and `v14`                                                                                            | Before and after `ff1764d`                                                                                                                        |
| Checkpoints `v15` and `v16`                                                                                            | Before and after `cf7b08f`                                                                                                                        |
| `~/myside-box-demo`                                                                                                    | The [demonstration of Box](box-demo.md), which runs only while somebody records                                                                   |

**Checkpoints hold credentials.** Each has the settings of its time. Two backups that an editor had left beside `workos.env` were deleted on 2026-12-28, but checkpoints from before
`v5` may still have them, and one had a secret that is in use. Nothing pointed to exposure, so nothing was replaced. Restoring such a checkpoint brings the files back.
Edit the file without leaving a copy, or delete the copy afterwards.

There the file after `--env-file` is `~/myside-data/workos.env`, and the rehearsal also needs the service's other variables, except the
three that step 4 sets.

**1. Checkpoint,** from your own machine. Note the ID, and see it in the list before you go on:

```sh
fly sprites checkpoint create -o my-org -s myside --comment "before update"
fly sprites checkpoint list -o my-org -s myside
```

**2. Build beside the live version,** on the Sprite. Compare the commit with the one on GitHub that has passed CI:

```sh
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git ~/myside-next && cd ~/myside-next
git log -1 --format=%H
export PATH=~/.local/share/mise/installs/node/24.24.0/bin:$PATH   # The Node.js of the service. The default there is 26.
npm ci && npm run build
[ -f ~/myside/.env ] && cp -p ~/myside/.env .env
```

**3. Copy the database, and prove that the copy works.** This stops with `FAILED` instead of leaving a copy that cannot be used:

```sh
export BACKUP=~/myside-data/backups/before-$(git rev-parse --short HEAD).db
node apps/api/deploy/backup.ts ~/myside-data/myside.db "$BACKUP"
```

**4. Try the new version on another copy,** reachable only from the Sprite. `sprite-env services get http` shows which file the service reads
its variables from: name that one after `--env-file`.

```sh
cp "$BACKUP" /tmp/rehearsal.db
NODE_ENV=production HOST=127.0.0.1 PORT=8099 DATABASE_PATH=/tmp/rehearsal.db \
  node --env-file=.env --disable-warning=ExperimentalWarning apps/api/dist/server.js &
sleep 3; curl -s http://127.0.0.1:8099/api/health; curl -s http://127.0.0.1:8099/api/session/options
kill %1; wait; rm -f /tmp/rehearsal.db*
```

Go on only with `{"status":"ok"}` and `{"workos":true,"visitorDemo":false,"demoUsers":[]}`, or `true` if `VISITOR_DEMOS` is set.

**5. Switch.** The app is away for a few seconds, and then the database is upgraded:

```sh
cd ~ && export PREVIOUS=myside-$(git -C myside rev-parse --short HEAD) && ls -d "$PREVIOUS"   # Must not exist yet.
OLD=$(pgrep -f '^[^ ]*node .*apps/api/dist/server.js'); sprite-env service stop http
while kill -0 "$OLD" 2>/dev/null; do sleep 0.25; done   # "stop" returns before the server has ended.
mv myside "$PREVIOUS" && mv myside-next myside
sprite-env service start http && sleep 3 && curl -s http://127.0.0.1:8080/api/health
readlink /proc/$(pgrep -f '^[^ ]*node .*apps/api/dist/server.js')/cwd   # Must be ~/myside.
```

The pattern begins with `node`, because in `fly sprites exec` the shorter one would also find the shell that runs these lines.

**Look at the last line, not only at the health.** On 2026-12-28 a start straight after the stop cancelled it: the old server went on from its renamed directory and was healthy.

Then follow [live verification](live-verification.md).

**To go back,** a person decides to lose what was saved since step 3. If the database's version has not changed, leave out the three
lines about the database:

```sh
cd ~ && OLD=$(pgrep -f '^[^ ]*node .*apps/api/dist/server.js'); sprite-env service stop http
while kill -0 "$OLD" 2>/dev/null; do sleep 0.25; done
mv myside myside-failed && mv "$PREVIOUS" myside   # In a new console, write the name from step 5.
mkdir -p myside-data/failed && mv myside-data/myside.db* myside-data/failed/
cp "$BACKUP" myside-data/myside.db   # In a new console, write the path from step 3.
sprite-env service start http
```

If the Sprite itself is damaged, `fly sprites restore -o my-org -s myside <ID>` returns the whole disk and its services to the
checkpoint. Everything since then is gone. Delete the previous version and old backups only when the new version has been verified.
