#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m venv --clear .homehub-photo-runtime
.homehub-photo-runtime/bin/python -m pip install --only-binary=:all: Pillow==13.0.0
# Fail closed before Vite can embed a privileged credential in browser assets.
python3 scripts/check-public-keys.py
bun run build
