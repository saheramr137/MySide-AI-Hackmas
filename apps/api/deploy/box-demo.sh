#!/usr/bin/env bash
# Starts the demonstration of Box on a Sprite, beside the running app, or stops it: docs/api/box-demo.md
set -euo pipefail
cd "$(dirname "$0")/../../.."
export PATH="$HOME/.local/share/mise/installs/node/24.24.0/bin:$PATH"
demo=apps/api/tests/live/box-demo.ts
# Closing the console does not end it on the Sprite. The pattern begins with "node", so it finds neither this shell nor the app.
if pkill -f "^node .*$demo"; then
  while pgrep -f "^node .*$demo" >/dev/null; do sleep 0.2; done
  echo "The earlier demonstration has ended"
fi
[ "${1:-}" = stop ] && exit 0
# Not through npm, so that the signal to stop reaches the program. It ends by itself if it is forgotten.
nohup timeout 2h node --disable-warning=ExperimentalWarning --env-file="$HOME/myside-data/workos.env" --import tsx $demo \
  >/tmp/box-demo.log 2>&1 </dev/null &
for _ in $(seq 50); do
  curl -sf http://127.0.0.1:8090/api/health >/dev/null && { cat /tmp/box-demo.log; exit 0; }
  sleep 0.2
done
cat /tmp/box-demo.log
exit 1
