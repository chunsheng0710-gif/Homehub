# Full-size release self-test and smaller fail-closed startup probe; no network or user data.
import io
import subprocess
import sys
import time
from PIL import Image, __version__

if __version__ != "13.0.0":
    raise RuntimeError("Unexpected decoder version")
if len(sys.argv) not in (2, 3) or (len(sys.argv) == 3 and sys.argv[2] != "--startup"):
    raise ValueError("Invalid decoder check mode")
started = time.monotonic()
startup = len(sys.argv) == 3
# Keep both output sizes and both codecs in the startup probe, including a real
# downscale to 640px. The unchanged 2560px stress check runs at every build and
# in --check-only CI. Production uploads remain unconditionally locked.
source_edge = 672 if startup else 2560
source = Image.new("RGB", (source_edge, source_edge), (50, 90, 120))
source.paste((190, 150, 70), (20, 20, min(2000, source_edge - 20), min(1900, source_edge - 20)))
buf = io.BytesIO()
source.save(buf, format="JPEG", quality=85)
del source
data = buf.getvalue()
for fmt in ("WEBP", "JPEG"):
    for edge in (2560, 640):
        result = subprocess.run(
            [sys.executable, "-I", sys.argv[1], str(edge), fmt, "82"],
            input=data,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env={"LANG": "C.UTF-8"},
            timeout=15,
            check=True,
        )
        assert 0 < len(result.stdout) <= 3 * 1024 * 1024
        with Image.open(io.BytesIO(result.stdout)) as image:
            image.load()
            assert image.size == (min(edge, source_edge), min(edge, source_edge))
            assert image.format == fmt
            assert not image.getexif()
            assert not any(k in image.info for k in ("exif", "xmp", "icc_profile", "comment"))
mode = "startup-672" if startup else "full-2560"
print(
    f"PASS HOMEHUB Render decoder self-test; upload gate unchanged; mode={mode}; "
    f"four variants; elapsed={time.monotonic() - started:.3f}s",
    flush=True,
)
