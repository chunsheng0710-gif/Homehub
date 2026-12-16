#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m venv --clear .homehub-photo-runtime
.homehub-photo-runtime/bin/python -m pip install --only-binary=:all: Pillow==13.0.0
# Fail closed before Vite can embed a privileged credential in browser assets.
python3 - <<'PY'
import base64
import json
import os

for name in ("VITE_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_PUBLISHABLE_KEY"):
    key = os.environ.get(name, "")
    allowed = key.startswith("sb_publishable_") and len(key) > len("sb_publishable_")
    if not allowed:
        try:
            payload = key.split(".")[1]
            claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
            allowed = len(key.split(".")) == 3 and claims.get("role") == "anon"
        except (IndexError, ValueError, TypeError, AttributeError):
            allowed = False
    if not allowed:
        raise SystemExit(f"Unsafe or missing public Supabase key: {name}")
PY
bun run build
