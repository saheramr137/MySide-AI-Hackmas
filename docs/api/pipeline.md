# Automatic deployment to the Sprite

[deploy.yml](../../.github/workflows/deploy.yml) puts `main` on the existing Sprite after CI has passed. **It is off** until
the repository variable `SPRITE_DEPLOY` is set, and it has never run against a real Sprite.

| `SPRITE_DEPLOY`  | After CI passes on `main` | Started by hand, on `main` |
| ---------------- | ------------------------- | -------------------------- |
| unset, any other | Nothing                   | Nothing                    |
| `manual`         | Nothing                   | Deploys                    |
| `automatic`      | Deploys                   | Deploys                    |

Pull requests and other branches never deploy. Neither does a commit that is no longer the newest on `main`.

## How a deployment works

1. **`package` job, without secrets:** checks that CI passed for this exact commit, runs `npm run check`, and packs only the
   built app and its package files.
2. **`deploy` job, one at a time:** checks that the commit is still the newest, uploads the package with a pinned `flyctl`, and
   starts [release.ts](../../apps/api/deploy/release.ts) on the Sprite.
3. **On the Sprite:** checks the SHA-256, that the service is private, in production mode and uses the Gemini connector, and that
   its database exists outside the releases. Then it installs the Linux packages in a new directory.
4. **Rehearsal:** starts the new release beside the live one, reachable only from the Sprite, on a **copy** of the database. The
   web app and `/api/health` must answer, orders must need sign-in, and demo accounts must be off.
5. **Switch:** moves the link `myside-current` and restarts the service. If the same checks fail now, the link moves back.

The service itself is never rewritten, so its variables, connector and private access stay. No Gemini request is made.

| On the Sprite, in `/home/sprite`          | Contents                                                            |
| ----------------------------------------- | ------------------------------------------------------------------- |
| `myside-current`                          | Link to the live release                                            |
| `myside-releases/<commit>-<time>`         | The live release and the two before it. Older ones are deleted      |
| `myside-releases/history.jsonl`           | Every change: time, commit, from and to                             |
| `myside-releases/last-failure.log`        | Output of the last release that was refused. Not in the public logs |
| `myside-data/myside.db`                   | The data. Never inside a release, never deleted                     |
| `myside-data/backups/before-<release>.db` | Made before a schema change. Never deleted automatically            |

## Turn it on

The repository is public, and so are its workflow logs. Do these steps in order, each with the owner's approval.

1. **`main` must hold the complete app.** Until #8, #9, #11, #16, #20, #24, #27 and the Gemini connection are merged, the rehearsal
   refuses `main`, because it shows orders without sign-in.
2. **Once, on the Sprite,** let the service start in the link. This restarts it, and changes only its directory:

   ```sh
   ln -s /home/sprite/myside /home/sprite/myside-current
   sprite-env services get http   # Every variable and option shown here must be repeated below.
   sprite-env services create http --port 8080 --protocol http --restart always \
     --cwd /home/sprite/myside-current \
     --env NODE_ENV=production --env HOST=0.0.0.0 --env PORT=8080 \
     --env DATABASE_PATH=/home/sprite/myside-data/myside.db --env GEMINI_API_KEY=placeholder \
     --env GOOGLE_GEMINI_BASE_URL="$(sprite-env connectors find gemini | jq -r .connector.gateway_base_url)" \
     --env GOOGLE_GENAI_API_VERSION=v1beta \
     -- /home/sprite/.local/share/mise/installs/node/24.24.0/bin/node \
     --env-file=/home/sprite/myside-data/workos.env \
     --disable-warning=ExperimentalWarning apps/api/dist/server.js
   ```

   `workos.env` holds the five variables for sign-in, outside the releases and readable only by its user (mode 600). Without that
   option, nobody can sign in. Never print the file, and never pass its values with `--env`. `NODE_ENV`, `PORT`,
   `DATABASE_PATH` and `GOOGLE_GEMINI_BASE_URL` stay with the service, because the pipeline reads them there.

3. **Create a token** that can only read, run commands and write files on this one Sprite, for 30 days
   ([scoped tokens](https://docs.fly.io/sprites/sprites-2/scoped-tokens)). It is shown once:

   ```sh
   fly tokens create sprites --org personal --name github-deploy --expiry 720h \
     --sprite myside-api=read,exec,fs
   ```

   It cannot delete the Sprite, restore a checkpoint or make the app public. It can run any command there, so it can read the
   data: treat it as a password. If a sleeping Sprite refuses it, add `start`. To revoke it, revoke
   `github-deploy` in the Sprites dashboard.

4. **On GitHub,** under Settings, Environments: create `sprite`, limit its deployment branches to `main`, add a required reviewer if
   someone should confirm each deployment, and add the secret there.

   | Name            | Kind                                                                | Value                                |
   | --------------- | ------------------------------------------------------------------- | ------------------------------------ |
   | `SPRITE_TOKEN`  | Secret of the environment `sprite`                                  | The new token, starting with `fm2_`  |
   | `SPRITE_NAME`   | Repository variable                                                 | `myside-api`                         |
   | `SPRITE_DEPLOY` | Repository variable. An environment's variable would have no effect | `manual`, and `automatic` only later |

5. **Try it by hand** with `manual`. When that has worked, and a rollback too, set `automatic`.

To turn it off, delete `SPRITE_DEPLOY`. A Gemini key is never needed on GitHub or on the Sprite.

## Use it

- **Deploy by hand:** Actions, Deploy, Run workflow, on `main`.
- **What is live:** the summary of the last successful run, or `status` below, which also shows the history.
- **Return to the release before:** `rollback`. For another one, add its directory's name. It is rehearsed on a copy of the data first.
  A later deployment replaces it, so revert the commit on `main` too.

```sh
fly sprites exec -s myside-api -- node /home/sprite/myside-releases/release.mts status
fly sprites exec -s myside-api -- flock -n /home/sprite/myside-releases/lock \
  node /home/sprite/myside-releases/release.mts rollback
```

## When something fails

| Message                             | What is live                       | What to do                                                           |
| ----------------------------------- | ---------------------------------- | -------------------------------------------------------------------- |
| `The upload failed`, `not ready`    | The earlier release                | Fix what it names, and run it again                                  |
| `refused before going live`         | The earlier release, not restarted | Read `last-failure.log` on the Sprite                                |
| `changes the database schema`       | The earlier release                | Read the migration, then run by hand with "Allow a database upgrade" |
| `The earlier release is live again` | The earlier release, restarted     | Read `sprite-env services logs http`                                 |
| `nothing was rolled back`           | The new release, unhealthy         | Correct it with a new commit, or use the backup, as below            |
| `and so is the earlier release`     | Perhaps nothing                    | Look at the service on the Sprite                                    |

**The database is never restored automatically,** and neither is a checkpoint: both discard what people saved since. To go back
over a schema change, a person decides to lose that work, stops the service, keeps a copy of `myside.db`, replaces it with the
backup, removes `myside.db-wal` and `myside.db-shm`, and then runs `rollback`.

## Limits

- Switching interrupts the app for the seconds it takes to start.
- If the workflow is cancelled during a switch, check `status` and `/api/health` before the next run.
- When the app is made public one day, the check that it is private has to be changed on purpose, in `release.ts`.
- A new Node.js version must be installed on the Sprite and set in the service first. Otherwise npm refuses the release.
