#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export HOMEHUB_PHOTO_PYTHON="$PWD/.homehub-photo-runtime/bin/python"
export HOMEHUB_PHOTO_SCRIPT="$PWD/scripts/photo-decode.py"
test -x "$HOMEHUB_PHOTO_PYTHON"
test -f "$HOMEHUB_PHOTO_SCRIPT"
test -f .output/server/index.mjs
"$HOMEHUB_PHOTO_PYTHON" -I scripts/photo-runtime-check.py "$HOMEHUB_PHOTO_SCRIPT"
if [ "${1:-}" = "--check-only" ]; then exit 0; fi
exec node .output/server/index.mjs
