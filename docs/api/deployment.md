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

Only requests through the connector count for the contest. **If the address is missing, requests go straight to Google** and fail, because the placeholder is no key.

**The server starts only with an address that it knows,** because the key and what people ask are sent there:

| Address                                                                                                                                                                                               | Accepted                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `https://generativelanguage.googleapis.com`                                                                                                                                                           | Always                                                               |
| `http://sprite.internal/v1/gateway/gemini/<connection>`, and on Sprites 1 `https://api.sprites.dev/v1/gateway/gemini/<connection>` ([documentation](https://docs.fly.io/sprites/concepts/connectors)) | Always                                                               |
| `http://127.0.0.1` or `http://localhost` with any port, alone or with the path of a connection, for a stand-in in tests                                                                               | Only if `HOST` is this machine, and never with `NODE_ENV=production` |

One `/` at the end makes no difference. Anything else ends the start with `Invalid environment variables: GOOGLE_GEMINI_BASE_URL`, without the value and before anything is sent, also while there is no key. The version can be `v1` or
`v1beta`, because it becomes a part of the address too. A redirect is never followed: it counts as a failure of Gemini. Step 4 of [an update](#update-a-running-sprite) starts the new version with the settings of the
Sprite, so it shows whether they are accepted before anything is exchanged.

## Connect Deepgram

1. In the Fly.io dashboard: **Connectors**, **Add connection**, Deepgram, and enter the key there.
2. Give access to the name prefix `myside`. A new connector refuses every Sprite until this is done.
3. If you use the connectors API, also limit it to the path `/v1/listen`. Reading aloud with `SPEECH_OUTPUT=deepgram` also needs `/v1/speak`. It is off for the contest, and was never tried through a connector.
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
   Nobody with another role gets in, including the default `member`. The app shows `baker` as "Team operator". The name stays, because real accounts have it: [older names](../contracts.md#older-names).
3. **Organization:** create one, and add each person to it with one of those roles.
4. **Sessions:** a short access token duration. A session ended in the dashboard, or a changed role, takes effect
   here when the token expires, as [WorkOS describes](https://workos.com/docs/authkit/sessions).

### Registration for anyone

`WORKOS_SIGN_UP=open` lets people register without an invitation. Each gets an empty workspace that only they can enter, with the role `personal`. **Nobody joins the organization,** and nobody is an owner or a
team operator by registering. Members sign in as before, with the role that the organization gave them.

In the WorkOS dashboard, besides the four steps above:

1. **Sign-up is enabled** for the environment, with email and password or with the providers of your choice. The waitlist is off, because it takes the place of registering.
2. **Email verification stays required.** The server refuses an address that is not confirmed.
3. **No rule adds people to the organization by themselves,** such as a domain policy with automatic membership. Whoever is a member is no individual, and the default role `member` opens nothing.
4. The redirect and sign-out addresses of this server are listed exactly, with the port. **The sign-in address, "Initiate login URI", exists only once.** WorkOS uses it for links in its emails, such as a forgotten
   password, so leave it at the deployed app. A second server, such as one on your own machine, works without it.

Nothing has to be done there for each person. To end somebody's access for good, add them to the organization and deactivate that membership: they are then refused, and cannot come back by registering again with the
same account. Deleting the user at WorkOS ends the access as well, but the same address can register again and starts empty. What the deleted account had stays in the database, where nobody can reach it, until the operator removes it.

| Variable                                     | Meaning                                                                                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WORKOS_SIGN_UP`                             | Empty or `0`: nobody can register. `1`: people with an invitation. `open`: anyone                                                                                       |
| `PERSONAL_ACCOUNTS`                          | How many people with the role `personal` there can be, 100 by default. When it is full, somebody new reads that no account is available. Whoever has one still signs in |
| `DAILY_REQUEST_LIMIT`, `MODEL_CALLS_PER_DAY` | [Limits](../contracts.md#limits) that everybody shares. Choose them for strangers too                                                                                   |

**To close it again,** set `1` or `0` and restart. Individuals are then signed out at their next request. Their data stays, and is there again with `open`. The database needs no migration in either direction.

**A staging environment of WorkOS is not meant for real customers,** as [WorkOS says](https://workos.com/docs/authkit/environments), and its providers use shared demo credentials. For the public, set up the production
environment: its own key, client ID, organization, roles and redirects over HTTPS, and credentials of your own for each provider.

The rest of the next section holds here too: one origin, a database of its own that starts empty, and what to check before announcing it. How to try it once with the real WorkOS:
[live verification](live-verification.md#10-registration-without-an-invitation).

### Optional registration for invited accounts

Keep one origin for the built app and API. Register the exact callback, including the local port.
After configuring AuthKit and the organization as above, enable registration in the intended WorkOS
environment. Test an invitation for the personal role. Set `WORKOS_SIGN_UP=1` on the server only after
deploying the matching web app. The sign-in screen then offers **Create an account**. This opens
AuthKit with the sign-up hint. Only an allowed organization membership and role grant access.
Opening the link grants no role. Check this with an invited person and an uninvited person.

Use an explicit, persistent `DATABASE_PATH` outside the repository in its own directory.
A new WorkOS database starts empty. Registration refuses a file with demo accounts or sample tables.
Keep older files and their backups. Some may also contain real imports. Review migration separately
before switching an existing deployment. Keep the same path across restarts. For an installation
without samples leave `VISITOR_DEMOS=0`. A separate visitor demo database can still contain examples.

`GET /api/session/options` includes `"signUp": true` when the server offers registration.
Check for an empty list of demo users and `"workos": true`. This only confirms local configuration.
Verify the hosted callback, sign-out and return sign-in before announcing availability.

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
| `WORKOS_SIGN_UP`, `PERSONAL_ACCOUNTS`                | Optional: [who can register](#registration-for-anyone)                                     |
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
Since then step 5 and the way back were rewritten, so that they stop when something fails. **These commands have not run on a Sprite yet,** only in tests, with stand-ins for its own commands.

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
if cp "$BACKUP" /tmp/rehearsal.db; then   # Without the copy, the server would make a new database and look healthy.
  NODE_ENV=production HOST=127.0.0.1 PORT=8099 DATABASE_PATH=/tmp/rehearsal.db \
    node --env-file=.env --disable-warning=ExperimentalWarning apps/api/dist/server.js &
  sleep 3; curl -s http://127.0.0.1:8099/api/health; curl -s http://127.0.0.1:8099/api/session/options
  kill %1; wait; rm -f /tmp/rehearsal.db*
fi
```

Go on only with `{"status":"ok"}` and `{"workos":true,"visitorDemo":false,"demoUsers":[]}`, or `true` if `VISITOR_DEMOS` is set.

**5. Switch.** The app is away for a few seconds. While nobody can write, the database is copied once more, and the versions are exchanged **only if that copy can be used.** Then the new version starts and upgrades the
database. If anything fails, it says `NOT SWITCHED` and why, and goes no further. Paste all of it at once:

```sh
cd ~ && export PREVIOUS=myside-$(git -C myside rev-parse --short HEAD)
export BACKUP=~/myside-data/backups/stopped-$(date +%Y%m%d-%H%M%S).db
(
  refuse() { echo "NOT SWITCHED: $1"; exit 1; }   # Ends only what is in these brackets, not the console.
  server() { pgrep -f '^[^ ]*node .*apps/api/dist/server.js'; }
  usable() {   # Without a database, or with an empty one, a server would make a new one and look healthy.
    node --disable-warning=ExperimentalWarning -e '
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(process.argv[1], { readOnly: true });
      const all = (sql) => db.prepare(sql).all();
      const sound = all("PRAGMA integrity_check")[0].integrity_check === "ok" && all("PRAGMA foreign_key_check").length === 0;
      process.exit(sound && all("SELECT name FROM sqlite_schema").length > 0 ? 0 : 1)' "$1"
  }

  cd ~ && [ "$PREVIOUS" != myside- ] && [ ! -e "$PREVIOUS" ] && [ -d myside ] && [ -d myside-next ] ||
    refuse "myside and myside-next must exist, and $PREVIOUS must not. Nothing was changed"
  sprite-env service stop http || refuse "the service could not be stopped. Nothing was changed"
  for _ in $(seq 60); do [ -z "$(server)" ] && break; sleep 0.25; done   # "stop" returns before the server has ended.
  [ -z "$(server)" ] || refuse "a server is still running. Nothing was changed"

  if ! node myside-next/apps/api/deploy/backup.ts myside-data/myside.db "$BACKUP"; then
    usable myside-data/myside.db || refuse "the database is missing or cannot be used. THE APP STAYS STOPPED"
    sprite-env service start http || refuse "there is no copy, and the version before does not start"
    refuse "there is no copy. The version before runs again with everything as it was"
  fi
  mv myside "$PREVIOUS" && mv myside-next myside || {
    [ -d myside ] || mv "$PREVIOUS" myside
    refuse "the directories could not be exchanged. THE APP STAYS STOPPED"
  }
  echo "To go back from a new console, first: export PREVIOUS=$PREVIOUS BACKUP=$BACKUP"
  sprite-env service start http && sleep 3 && curl -s http://127.0.0.1:8080/api/health
  readlink /proc/$(server)/cwd   # Must be ~/myside.
)
```

The pattern begins with `node`, because in `fly sprites exec` the shorter one would also find the shell that runs these lines.

**Look at the last line, not only at the health.** On 2026-12-28 a start straight after the stop cancelled it: the old server went on from its renamed directory and was healthy.

Then follow [live verification](live-verification.md).

**To go back,** a person decides to lose what was saved since step 5. The version before and the copy from step 5 take their places again. What was there is kept: the version in `~/myside-failed-…`, and in
`~/myside-data/failed/…` the database with the files beside it and the open demonstrations, whose visitors begin again. The copy is put on the disk and checked **before the service is stopped,** and nothing starts unless everything has worked.
If the database still has [the version](#upgrade-the-database) that step 5 has printed for the copy, nothing needs to be lost: write `DATA=keep` in the first line, and only the versions of MySide are exchanged.
In a new console, first set the two names that step 5 has printed. Then paste all of it at once:

```sh
DATA=restore   # Or DATA=keep, as above.
(
  refuse() { echo "NOT GONE BACK: $1"; exit 1; }
  server() { pgrep -f '^[^ ]*node .*apps/api/dist/server.js'; }
  usable() {   # Without a database, or with an empty one, a server would make a new one and look healthy.
    node --disable-warning=ExperimentalWarning -e '
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(process.argv[1], { readOnly: true });
      const all = (sql) => db.prepare(sql).all();
      const sound = all("PRAGMA integrity_check")[0].integrity_check === "ok" && all("PRAGMA foreign_key_check").length === 0;
      process.exit(sound && all("SELECT name FROM sqlite_schema").length > 0 ? 0 : 1)' "$1"
  }

  cd ~ && NOW=$(date +%Y%m%d-%H%M%S) || refuse "there is no home directory or no time. Nothing was changed"
  FAILED=myside-failed-$NOW ASIDE=myside-data/failed/$NOW RESTORED=myside-data/restored-$NOW.db
  not_yet() { rm -f "$RESTORED" "$RESTORED-wal" "$RESTORED-shm"; refuse "$1. Nothing was changed"; }
  [ -d myside ] && [ -n "$PREVIOUS" ] && [ -d "$PREVIOUS" ] || not_yet "there is no version before at '$PREVIOUS'"
  if [ "$DATA" != keep ]; then   # A file with another one beside it is in use, and not a complete copy.
    [ ! -s "$BACKUP-wal" ] && cp "$BACKUP" "$RESTORED" && usable "$RESTORED" || not_yet "there is no usable copy at '$BACKUP', or no room for it"
    rm -f "$RESTORED-wal" "$RESTORED-shm"   # Empty, from looking at it.
  fi
  sprite-env service stop http || not_yet "the service could not be stopped"
  for _ in $(seq 60); do [ -z "$(server)" ] && break; sleep 0.25; done   # "stop" returns before the server has ended.
  [ -z "$(server)" ] || not_yet "a server is still running"

  data_back() { for file in "$ASIDE"/*; do [ ! -e "$file" ] || mv "$file" myside-data/ || return; done; }
  code_back() { [ -d "$FAILED" ] || return 0; [ ! -d myside ] || mv myside "$PREVIOUS" || return; mv "$FAILED" myside; }
  undo() {
    data_back && code_back && rm -f "$RESTORED" && refuse "$1. THE APP STAYS STOPPED, and everything is where it was"
    refuse "$1. THE APP STAYS STOPPED, and not everything could be put back"
  }
  if [ "$PREVIOUS" != myside ]; then
    mv myside "$FAILED" && mv "$PREVIOUS" myside || undo "the directories could not be exchanged"
  fi
  if [ "$DATA" != keep ]; then
    mkdir -p "$ASIDE" || undo "there is no place for the database"
    for file in myside.db myside.db-wal myside.db-shm myside.db-journal demos; do
      [ ! -e "myside-data/$file" ] || mv "myside-data/$file" "$ASIDE/" || undo "$file could not be set aside"
    done
    mv "$RESTORED" myside-data/myside.db || undo "the copy could not be put in place"
  fi
  usable myside-data/myside.db || undo "the database is missing or cannot be used"
  sprite-env service start http && sleep 3 && curl -s http://127.0.0.1:8080/api/health
  readlink /proc/$(server)/cwd   # Must be ~/myside.
)
```

**If step 5 or the way back has refused,** the last line says why. Never start the service by hand while `~/myside-data/myside.db` is missing: the server would make a new, empty database and look healthy.

| It says                                                         | The app                                                                                                               | What to do                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Nothing was changed`                                           | Runs as before, except after `a server is still running`: then the service is stopped, but not every server has ended | Correct what it names, and paste the step again. `pgrep -af apps/api/dist/server.js` shows the servers. One from step 4 may have been forgotten: end it with `kill` and its number. If the service was stopped already and cannot be stopped twice, leave out the line with `service stop`. The lines after it still make sure that no server runs                                |
| `there is no copy. The version before runs again`               | Runs as before                                                                                                        | Read the line with `FAILED`. If the disk is full, `df -h ~` shows it                                                                                                                                                                                                                                                                                                              |
| `there is no copy, and the version before does not start`       | Stopped. Nothing was exchanged                                                                                        | Read the line with `FAILED`, and `sprite-env services logs http`. Then `sprite-env service start http`                                                                                                                                                                                                                                                                            |
| `the database is missing or cannot be used`                     | Stopped                                                                                                               | Do not start it. If the file was only moved, move it back, with the files beside it, and then start the service. Otherwise put the last good copy in its place, such as the one from step 3: `export PREVIOUS=myside BACKUP=~/myside-data/backups/before-….db`, and paste the way back. With `PREVIOUS=myside` it exchanges only the data. What was saved since that copy is lost |
| `the directories could not be exchanged. THE APP STAYS STOPPED` | Stopped. The database is unchanged                                                                                    | `git -C ~/myside log -1 --format=%h; ls -d ~/myside*` shows what is where. When the version before is in `~/myside` again, `sprite-env service start http`                                                                                                                                                                                                                        |
| `everything is where it was`                                    | Stopped. The version from step 5 and its data are in place                                                            | Correct what it names, and paste the way back again. Or have that version back with `sprite-env service start http`                                                                                                                                                                                                                                                               |
| `not everything could be put back`                              | Stopped                                                                                                               | Start nothing. Move what is in the newest directory in `~/myside-data/failed` back to `~/myside-data`, all of it together, and then `~/myside-failed-…` to `~/myside`. Then it is as in the line above                                                                                                                                                                            |

"Cannot be used" means that the file is empty or damaged, or that something is missing that a record refers to. A value that is not allowed prevents the copy too, but the version before has worked with it until now, so it runs again.

If the Sprite itself is damaged, `fly sprites restore -o my-org -s myside <ID>` returns the whole disk and its services to the
checkpoint. Everything since then is gone. Delete the previous version and old backups only when the new version has been verified.

## Upgrade the database

**This version of MySide keeps its database in version 10,** and the deployed one in version 6. A server that finds an older file upgrades it when it starts, in one transaction: everything or nothing.

Version 8 stores the role `personal` and the views that people keep. Versions 9 and 10 only add tables: what somebody has confirmed about themselves (`focus_items`), and the consent and the queue for the [search copy of memory](../contracts.md#search-copy-of-memory).

| The file                                             | What the server does                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| None yet                                             | Creates it, with the example records                                                                      |
| Version 0 to 6                                       | Upgrades it. The live database has version 6                                                              |
| Version 7, with or without the table `saved_views`   | Upgrades it. Two branches used the number 7 for different tables, so the server looks which of them it is |
| Version 8 or 9                                       | Upgrades it, by adding tables only                                                                        |
| Version 10                                           | Checks its structure and writes nothing                                                                   |
| Anything else, also a known number with other tables | Refuses to start, and changes nothing                                                                     |

No record is changed, with one exception: a conversation about data from the version 7 without `saved_views` gets an empty list of answers. **Nobody's role is guessed.** Until version 8 a personal account was
stored as `baker`. It is corrected when WorkOS confirms the person again, at the next sign-in or renewal of the session. What a real person may do never depends on it.

**Before:** the versions of MySide before this one refuse a file of version 10, so the only way back is a copy of the older file. The [pipeline](pipeline.md#when-something-fails) refuses this step until a person runs it with
"Allow a database upgrade". By hand, follow [the steps above](#update-a-running-sprite) as for any update. Step 4 already upgrades a copy, and step 5 exchanges nothing unless it has made another one.

**Afterwards,** the server is healthy only if the upgrade has succeeded. References and the whole file are checked before the first change and again after the last one. On a developer's PC the upgrade to version 8 took 6 ms with a
file of 0.2 MB and about 0.7 s with one of 414 MB, of which the check before the first change was 0.2 s. A file that is up to date is not read like this again: only its structure is compared at each start, which took 1 to 2 ms with version 8. From 6 to 10 at once was tried with a small file: [rehearsal](../release-plan.md#what-was-rehearsed).

To see the version, with `10` as the answer after the upgrade and `6` before it:

```sh
node -e "const { DatabaseSync } = require('node:sqlite'); console.log(new DatabaseSync(process.argv[1], { readOnly: true }).prepare('PRAGMA user_version').get().user_version)" ~/myside-data/myside.db
```

**If the server does not accept the file,** it says why, without any record, and the version before can be started again with the same file. What is unchanged:

| What happened                                                           | The file afterwards                                                                                                                                                                               |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refused, because of its version or its structure                        | The same bytes                                                                                                                                                                                    |
| The upgrade failed, and the file used a write-ahead log, as a live one  | The same bytes                                                                                                                                                                                    |
| The upgrade failed, and the file used none, as a copy that was put back | The same version, structure and records, but it uses a write-ahead log from now on. Every version of MySide sets this when it starts. So its checksum differs                                     |
| The server was ended in the middle                                      | The same version, structure and records. What was not finished can be in `myside.db-wal` beside it, and is dropped at the next start. **Never move or copy the file without the files beside it** |

If the server before was ended without warning, its last changes are still in `myside.db-wal`. Opening the file, also to refuse it, moves them in. Then its bytes differ, but nothing is lost.

| Message                                             | What it means                                                                                             | What to do                                                                                    |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `is not one of version …, as it says`               | A table, an index or a rule is missing, different or not known                                            | Find out who changed the file. Do not change `user_version` to get past this                  |
| `written by a newer version`                        | The file was used by a later version of MySide                                                            | Start that version, or go back to a copy                                                      |
| `check the stored …`                                | A record breaks a rule that is new, or a conversation about data is not in a form that MySide has written | A person corrects this record, on a copy first                                                |
| `something that … refers to is missing`             | A record belongs to a person or a thing that is not there                                                 | The same. `PRAGMA foreign_key_check` on a copy shows which                                    |
| `it is damaged, or has a value that is not allowed` | The whole file was checked, and something is wrong with it                                                | `PRAGMA integrity_check` on a copy shows what. If the file is damaged, use the last good copy |

**To go back** from version 10, follow "To go back" above with the copy from step 5, and leave `DATA=restore`: the version before refuses a file of version 10. What was saved since is lost, but stays in `myside-data/failed`. So do the
open demonstrations, because they are upgraded too, when their visitor comes back.

**The next change of the database** is a new step at the end of `STEPS` in `infrastructure/schema.ts`. A step that was released, or only pushed, never changes. `tests/old-databases.ts` keeps the tables of every version as they
were, so a changed step fails the tests.
