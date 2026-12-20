#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m venv --clear .homehub-photo-runtime
.homehub-photo-runtime/bin/python -m pip install --only-binary=:all: Pillow==13.0.0 pillow-heif==1.9.0
# Fail closed before Vite can embed a privileged credential in browser assets.
python3 scripts/check-public-keys.py
# Render runs a standalone Node server; do not use the default Cloudflare Worker preset.
NITRO_PRESET=node-server bun run build
# Mandatory full-resolution decoder validation for every deploy, before release.
bash scripts/render-photo-start.sh --check-only
