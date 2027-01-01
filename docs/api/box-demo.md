# Showing Box without touching real records

For the recording. It shows the whole way with the **real Box**, on made-up orders that exist only in memory. The live database is never opened, and
everything but reports sent to Box is gone when it stops. **Never import in the running app instead:** an imported order cannot be deleted there, and blocks the reset of the examples.

| Part                             | In this demonstration                                                                                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The app, its rules and its pages | Real                                                                                                                                                                              |
| Box: list, download, upload      | Real, through the Sprites connector, with the four files of [box-example](box-example)                                                                                            |
| Signing in                       | A stand-in: whoever opens it is the owner Nadia or the team operator Karim. Never say that WorkOS signed them in here                                                             |
| The agent                        | Set phrases only, so it uses nothing of Gemini's quota. Record the agent in the [main demonstration](../submission.md#demonstration-60-to-90-seconds-with-speech-and-shared-work) |

**Who can open it:** only whoever runs the command. It listens on the Sprite's own `127.0.0.1`, which its address does not lead to, and `fly` passes it on to your machine.

## Start

In PowerShell, on a machine that is signed in to Fly.io. The first command answers with two addresses, and the second one stays open while you record:

```powershell
fly sprites exec -o personal -s myside-api -- bash /home/sprite/myside-box-demo/apps/api/deploy/box-demo.sh
fly sprites proxy -o personal -s myside-api 8090 8091
```

Owner: <http://127.0.0.1:8090/orders>. Team operator: <http://localhost:8091/orders>. The names differ on purpose, because a browser shares cookies between ports.

**For a clean take,** run the first command again and sign in again: it replaces the earlier demonstration. **At the end,** run it with `stop` after it, and press Ctrl+C in the second one. If it is forgotten, it ends after two hours.

It is prepared on the Sprite since 2026-12-28, beside the running app, and was tried there in a browser: [results](progress.md#box). To prepare it again:

```sh
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git ~/myside-box-demo && cd ~/myside-box-demo
export PATH=~/.local/share/mise/installs/node/24.24.0/bin:$PATH
npm ci && npm run build
```

## What to show, about 40 seconds

| As       | Do                                                    | Seen                                                                          |
| -------- | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| Owner    | Orders, then the import. Choose `orders-mistakes.csv` | Four mistakes, each with its line, and no way to import                       |
| Owner    | Choose `orders.csv`, look, and import                 | Six orders, also with Arabic names. Before the confirmation nothing is stored |
| Operator | Look at the orders                                    | The six are there. The operator is offered no import                          |
| Owner    | Choose `orders-conflict.csv`                          | Both values of each conflict, and nothing is overwritten                      |
| Owner    | Open the report, and send it to Box                   | The file in `MySide reports`. It has only made-up orders                      |

**Judges** cannot open this, and their own demonstrations have no Box, because a visitor must not reach the connected account. They see it in the recording, and can read the
[evidence](progress.md#box).
