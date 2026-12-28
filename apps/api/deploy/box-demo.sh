#!/usr/bin/env bash
# Starts the demonstration of Box on a Sprite, beside the running app: docs/api/box-demo.md
set -euo pipefail
cd "$(dirname "$0")/../../.."
export PATH="$HOME/.local/share/mise/installs/node/24.24.0/bin:$PATH"
# Not through npm, so that the signal to stop reaches the program.
exec node --disable-warning=ExperimentalWarning --env-file="$HOME/myside-data/workos.env" --import tsx apps/api/tests/live/box-demo.ts
