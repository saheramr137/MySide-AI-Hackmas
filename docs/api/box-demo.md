# Showing Box without touching real records

For the recording. It shows the whole way with the **real Box**, on made-up orders that exist only in memory. The live database is never opened, and
everything but reports sent to Box is gone when it stops. **Never import in the running app instead:** an imported order cannot be deleted there, and blocks the reset of the examples.

| Part                             | In this demonstration                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| The app, its rules and its pages | Real                                                                                                                                             |
| Box: list, download, upload      | Real, through the Sprites connector, with the four files of [box-example](box-example)                                                           |
| Signing in                       | A stand-in: whoever opens it is the owner Nadia or the baker Karim. Never say that WorkOS signed them in here                                    |
| The agent                        | Set phrases only, so it uses nothing of Gemini's quota. Record the agent in the [main demonstration](../submission.md#demonstration-110-seconds) |

**Who can open it:** only whoever runs the command. It listens on the Sprite's own `127.0.0.1`, which its address does not lead to, and `fly` passes it on to your machine.

## Start

In PowerShell, on a machine that is signed in to Fly.io. It is ready when it names two addresses. Stop it with Ctrl+C, and start it again for a clean take.

```powershell
fly sprites exec -o personal -s myside-api -- bash /home/sprite/myside-box-demo/apps/api/deploy/box-demo.sh
```

Owner: <http://127.0.0.1:8090/orders>. Baker: <http://localhost:8091/orders>. The names differ on purpose, because a browser shares cookies between ports.

To prepare it once, on the Sprite, beside the running app:

```sh
git clone https://github.com/saheramr137/MySide-AI-Hackmas.git ~/myside-box-demo && cd ~/myside-box-demo
export PATH=~/.local/share/mise/installs/node/24.24.0/bin:$PATH
npm ci && npm run build
```

## What to show, about 40 seconds

| As    | Do                                                    | Seen                                                                          |
| ----- | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| Owner | Orders, then the import. Choose `orders-mistakes.csv` | Four mistakes, each with its line, and no way to import                       |
| Owner | Choose `orders.csv`, look, and import                 | Six orders, also with Arabic names. Before the confirmation nothing is stored |
| Baker | Look at the orders                                    | The six are there. The baker is offered no import                             |
| Owner | Choose `orders-conflict.csv`                          | Both values of each conflict, and nothing is overwritten                      |
| Owner | Open the report, and send it to Box                   | The file in `MySide reports`. It has only made-up orders                      |

**Judges** cannot open this, and their own demonstrations have no Box, because a visitor must not reach the connected account. They see it in the recording, and can read the
[evidence](progress.md#box).
