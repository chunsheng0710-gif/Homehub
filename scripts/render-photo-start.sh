#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export HOMEHUB_PHOTO_PYTHON="$PWD/.homehub-photo-runtime/bin/python"
export HOMEHUB_PHOTO_SCRIPT="$PWD/scripts/photo-decode.py"
export HOMEHUB_HEIF_PYTHON="$HOMEHUB_PHOTO_PYTHON"
export HOMEHUB_HEIF_SCRIPT="$PWD/scripts/photo-heic-decode.py"
HEIF_FIXTURE="$PWD/.homehub-photo-runtime/startup.heic"
test -f "$HOMEHUB_HEIF_SCRIPT"
test -x "$HOMEHUB_PHOTO_PYTHON"
test -f "$HOMEHUB_PHOTO_SCRIPT"
test -f .output/server/index.mjs
if [ "${1:-}" = "--check-only" ]; then
  "$HOMEHUB_PHOTO_PYTHON" -I scripts/photo-runtime-check.py "$HOMEHUB_PHOTO_SCRIPT"
  "$HOMEHUB_HEIF_PYTHON" -I scripts/photo-heif-runtime-check.py "$HOMEHUB_HEIF_SCRIPT" "$HEIF_FIXTURE" build
  exit 0
fi
# The full-size stress check is mandatory at build; this still exercises every
# codec/size option before opening the listener. No failure is ignored.
"$HOMEHUB_PHOTO_PYTHON" -I scripts/photo-runtime-check.py "$HOMEHUB_PHOTO_SCRIPT" --startup
"$HOMEHUB_HEIF_PYTHON" -I scripts/photo-heif-runtime-check.py "$HOMEHUB_HEIF_SCRIPT" "$HEIF_FIXTURE" startup
exec node .output/server/index.mjs
