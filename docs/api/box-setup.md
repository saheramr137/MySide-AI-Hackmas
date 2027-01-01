# Connecting Box, and proving that it works

**Parts 1 and 2 are done: on 2026-12-28 everything passed with the real Box,** also the upload ([results](progress.md#box)). So is part 3, in the private app, on the same day. What it does: [Box](box.md).

| Part                               | Who           | Touches the running app                         |
| ---------------------------------- | ------------- | ----------------------------------------------- |
| 1. [Connect](#1-connect)           | Project owner | No. MySide on the Sprite has no code for it yet |
| 2. [Prove it](#2-prove-it)         | API area      | No. It reads the database once, to copy it      |
| 3. [Switch it on](#3-switch-it-on) | API area      | Yes, so it needs the project owner's approval   |

## 1. Connect

About a quarter of an hour. **Use a private browser window for all of it,** so that a Box account you are already signed in to is not connected by mistake.

1. **Make a Box account only for MySide** at [box.com](https://www.box.com), with the free plan for one person. Never use a personal account: the connection can read, change and delete everything that this
   account can open. Do not share anything with it, and delete any example files that Box puts into it.
2. **Make two folders** at the top level: `MySide orders` and `MySide reports`.
3. **Upload the four files** of [box-example](box-example) into `MySide orders`: `orders.csv`, `orders-next.csv`, `orders-conflict.csv` and `orders-mistakes.csv`. All names in them are made up. **Do not open them in
   Excel first,** because saving changes them. Leave `MySide reports` empty.
4. **Note the number of each folder.** Open it in Box: it is the end of the address, `https://app.box.com/folder/<number>`.
5. **Connect it.** In the same window, sign in to the Fly.io dashboard, and open **Connectors, Add connection, Box**. Continue with Box, check that the page of Box names **the MySide account**, and approve.
6. **Limit it to one Sprite.** On the page of the new connector, turn **Allow all sprites** off, set **Name Prefix** to `myside-api`, see that **Authorized Sprites** lists only `myside-api`, and press **Save**. Until then
   every Sprite is refused.
7. **Tell the API area two things:** the number of the folder for orders and the number of the folder for reports. They are not secrets. Never send a password, a token or a code.

**To undo it** at any time: delete the connector in the Fly.io dashboard. MySide never has a credential, so nothing is left behind.

## 2. Prove it

**First replace `orders-mistakes.csv` in Box** with the one from the project. A word in its notes changed on 2026-12-31, and the first check compares every byte.

On the Sprite, in a directory of its own, with settings of its own. The running app, its settings and its data stay as they are. Not a deployment.

```sh
export PATH=~/.local/share/mise/installs/node/24.24.0/bin:$PATH
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git ~/myside-box-trial && cd ~/myside-box-trial
git log -1 --format=%H   # The commit on main that has passed CI.
npm ci && npm run build:contracts
export ORDERS=<number> REPORTS=<number>
export BOX=$(sprite-env connectors find box |
  node -pe 'const f = JSON.parse(fs.readFileSync(0)); f.match === "connected" ? f.connector.gateway_base_url : ""')
echo "${BOX:-NOT CONNECTED}"   # If not, look at "match" and part 1, step 6.
```

**First: is this the right account?** The two folders must be all there is. If there is anything else, **stop** and ask the project owner:

```sh
curl -sS "$BOX/2.0/folders/0/items?fields=type,name"
```

A 404 here can mean that the gateway wants the address without `/2.0`. Try that, and leave it out below as well.

**Then the settings,** in a file of their own:

```sh
umask 077 && cat > ~/myside-data/box-trial.env <<EOF
BOX_CONNECTOR_URL=$BOX/2.0
BOX_ORDERS_FOLDER_ID=$ORDERS
EOF
trial() { node --disable-warning=ExperimentalWarning --env-file="$HOME/myside-data/workos.env" \
  --env-file="$HOME/myside-data/box-trial.env" --import tsx "$@"; }
trial apps/api/src/check-files.ts                              # Lists and downloads. Uses no records.
trial apps/api/tests/live/box-live.ts ~/myside-data/myside.db  # Everything below, on a copy that is deleted at the end.
```

The second command signs in with a stand-in for WorkOS, because WorkOS sends people only to the running app. Everything else is real: the connector, the endpoints, the rules and the database. In between it shows an
error named `made up`, which it causes itself to see that nothing is stored halfway. It ends with "Everything that was tried works.", or at the first line that begins with `FAILS`.

| It proves              | With                  | Expected                                                                                                  |
| ---------------------- | --------------------- | --------------------------------------------------------------------------------------------------------- |
| Download               | All four files        | The same bytes as in the project, with the checksum that Box names                                        |
| Preview                | `orders.csv`          | 6 new orders, Arabic names whole, `notes` not imported, and nothing stored                                |
| Validation             | `orders-mistakes.csv` | 4 problems: no number, `2.5`, `8:45 PM`, another day. Cannot be confirmed                                 |
| All or nothing         | `orders.csv`          | A failure that is made to happen at the last order leaves none of the 6                                   |
| Import                 | `orders.csv`          | 6 orders, 46 units. Earlier orders are as they were                                                       |
| Duplicates             | `orders.csv` again    | Nothing is added, for the same request and for a new one                                                  |
| Next file, completing  | `orders-next.csv`     | 1 new, 2 known, 1 line twice. 4 completed units are kept, and so are the orders that this file leaves out |
| Conflicts              | `orders-conflict.csv` | Order 1043, 12 against 15 units, and 1044, 18:45 against 20:00. The new order beside them is not stored   |
| Protection, permission |                       | The reset is refused, and a team operator gets 403                                                        |
| Report to download     |                       | Every order, with what is completed and what is left                                                      |
| Upload of the report   |                       | One file, also when the request is repeated, with the same content as the download                        |

**Last, the upload.** The connector takes files at `/upload`, without `/2.0`: MySide adds `/files/content`. `$BOX/2.0`, `$BOX/upload/2.0` and `$BOX/upload/api/2.0` are refused with 403.

```sh
printf 'BOX_UPLOAD_CONNECTOR_URL=%s/upload\nBOX_REPORTS_FOLDER_ID=%s\n' "$BOX" "$REPORTS" >> ~/myside-data/box-trial.env
trial apps/api/src/check-files.ts                              # Adds one small made-up file, once.
trial apps/api/tests/live/box-live.ts ~/myside-data/myside.db  # Adds one report each time.
```

If it fails, leave both settings out: reports are then downloaded, and the page says so. A Custom API connector for `upload.box.com` is not a way out, because it needs a token that stays valid, and those of Box
[end after about an hour](https://developer.box.com/guides/authentication/tokens/).

**What the connector can do,** to be written down as it is. On 2026-12-28 it was the first line: `200`, without a redirect. Never add `-L`, and never print the whole address: Box puts the secret that opens the file into its path. This shows only the status and the host:

```sh
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' "$BOX/2.0/files/<number of a file>/content" | sed -E 's#(https?://[^/?]+).*#\1#'
```

| Seen                                                      | Meaning                                                                 | What is reported                                                                                       |
| --------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `200`                                                     | The gateway follows Box's redirect itself                               | Downloads work, if the trial passes                                                                    |
| `302 https://dl.boxcloud.com`, or another `.boxcloud.com` | The gateway passes the redirect on, and MySide follows it once          | The same                                                                                               |
| `302` to any other host                                   | MySide refuses it. **The list of hosts is not widened to make it work** | Downloads are not supported. The project owner decides, with the documentation of Box at hand          |
| `403` or `404`, while the list of files works             | The connector does not allow this path                                  | Downloads are not supported, so there is no import from Box                                            |
| Sending: `Box failed: status …` in the first command      | The connector does not take files                                       | Sending is not supported. Reports are downloaded in the app, and nobody says that they are sent to Box |

MySide itself holds no credential for Box, so it has none to pass on. It follows one redirect at most, only for a download, only over HTTPS and only to `.boxcloud.com`, and sends nothing there that says who asks.
Nobody gets around a refusal: no token in the settings, no other address, no wider access than in part 1.

**Then:** write the lines that were said, the commit and the date into the [progress page](progress.md), correct what [Box](box.md) says is unknown, and clean up:

```sh
rm -f ~/myside-data/box-trial.env && rm -rf ~/myside-box-trial
curl -s http://127.0.0.1:8080/api/health   # The running app, as before.
```

The project owner deletes the test files in `MySide reports`.

## 2a. Repeat it with the release candidate

**Not done yet with the real Box.** Since the proof of 2026-12-28, the words in reports changed (`completed` instead of `baked`), and a report counts as sent only if Box confirms it with `201`. All commands below ran on 2027-01-01 against a
stand-in, with a made-up database in the format of the deployed version, which stayed as it was.

| Before                                                                                                                                  | Who                    |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| The release candidate is committed and pushed, and CI has passed. The Sprite can only reach what is on GitHub                           | Project owner approves |
| `orders-mistakes.csv` in `MySide orders` is replaced by the one of the project, without opening it in Excel. This changes a file in Box | Project owner          |
| Waking the Sprite is fine now. The running app is not stopped, changed or restarted by any step                                         | Project owner          |

1. On your computer: `fly sprites console -o personal -s myside-api`
2. On the Sprite, everything of [part 2](#2-prove-it), with two differences. The code comes from the branch of the candidate, and its last commit must be the one that CI has passed:

   ```sh
   git clone --branch feature/ms-d02-11-release-candidate https://github.com/saheramr137/MySide-AI-Hackmas.git ~/myside-box-trial && cd ~/myside-box-trial
   git log -1 --format=%H
   ```

3. `check-files.ts` must say `Works` for listing and downloading, and `box-live.ts` must end with "Everything that was tried works."
4. Then both again with the two lines for reports. `check-files.ts` leaves the file `myside-connection-check.csv`, and each run of `box-live.ts` one report.
5. In Box, open the newest report in `MySide reports`. Its first line is `order_id,customer,quantity,completed,left,pickup_time`, and the names in Arabic are whole.
6. Clean up, as at the end of part 2, and check that the running app still answers.

**One line is expected to look like an error:** `Unexpected error: SQLite constraint …`. The trial causes it, to see that nothing is stored halfway.

**Stop, and change nothing in Box or in its rights,** if a line begins with `FAILS`. Note the line and what stands before it:

| Line                                                        | Meaning                                                                                                  |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Box failed: status 401` or `403`, and `PROVIDER_FORBIDDEN` | The connection has ended, or this Sprite may not use it: part 1, steps 5 and 6                           |
| `Box failed: status 404`, and `PROVIDER_FORBIDDEN`          | The number of the folder, or the address without `/2.0`                                                  |
| `Box failed: status 429`                                    | Too many requests. Wait a few minutes                                                                    |
| `Box failed: TimeoutError`, or status 500 and above         | Box or the gateway. Nothing was changed, and the same command can run again                              |
| `Box failed: Error` while sending                           | The answer was not `201`. Look whether the file is in `MySide reports`, and write down what came instead |
| The downloaded files are not as they are in the project     | A file in Box was opened and saved in between. Replace it                                                |

**On your own computer this cannot be tried:** the connector answers only to the Sprite.

## 3. Switch it on

**Approved and done on 2026-12-28,** with `e00c55a`: [results](progress.md#deployed-version). There the settings were rehearsed on a copy and came with the new version. The project owner did the four steps below on the same day, and a team operator was refused: [results](live-verification.md#8-box).

Needs an approval of its own. [Deploy](deployment.md#update-a-running-sprite) first, without the settings, and check that Box does not appear. Then add those that part 2 proved to `~/myside-data/workos.env`, and restart.

The project owner, signed in as an owner with a real account, in both languages:

1. Opens the orders and follows the link to import. The four files are there.
2. Chooses `orders-mistakes.csv` and sees four problems, and no way to import. **Then goes back.**
3. Chooses `orders.csv`, sees six orders, **and goes back without importing.**
4. Opens the report and downloads it. The names in Arabic are whole.

**Do not import into the live records before the recording and the judging.** To show an import, use the [demonstration on made-up records](box-demo.md). An imported order cannot be deleted in the app, it changes the numbers of the [demonstration](../submission.md#demonstration-110-seconds-of-the-deployed-version), and the
reset of the examples is refused from then on. The way back is the backup from before.

**To switch it off:** remove the settings that begin with `BOX_`, and restart. The orders that are there stay.
