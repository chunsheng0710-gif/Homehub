"""Local decoder regression: check successful probe and reject decoder failures."""
import pathlib
import subprocess
import sys
import tempfile

root = pathlib.Path(__file__).resolve().parents[1]
checker = root / "scripts/photo-runtime-check.py"
decoder = root / "scripts/photo-decode.py"

def run(path, *mode):
    return subprocess.run(
        [sys.executable, "-I", str(checker), str(path), *mode],
        capture_output=True, text=True, timeout=90,
        env={"LANG": "C.UTF-8"},
    )

ok = run(decoder, "--startup")
assert ok.returncode == 0, ok.stderr
assert "mode=startup-672; four variants" in ok.stdout
print(ok.stdout.strip())
with tempfile.TemporaryDirectory() as directory:
    broken = pathlib.Path(directory) / "broken.py"
    broken.write_text("raise RuntimeError('synthetic decoder failure')\n")
    for mode in ((), ("--startup",)):
        result = run(broken, *mode)
        assert result.returncode != 0
        assert "PASS HOMEHUB" not in result.stdout
bad_mode = run(decoder, "--unknown")
assert bad_mode.returncode != 0 and "PASS HOMEHUB" not in bad_mode.stdout
print("PASS: both decoder check modes fail closed; unknown mode rejected; no production access")
