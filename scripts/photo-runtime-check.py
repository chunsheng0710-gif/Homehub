# Fixed synthetic self-test at startup; no network, user photos or database access.
import io
import subprocess
import sys
from PIL import Image, __version__

if __version__ != "13.0.0":
    raise RuntimeError("Unexpected decoder version")
source = Image.new("RGB", (2560, 2560), (50, 90, 120))
source.paste((190, 150, 70), (20, 20, 2000, 1900))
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
            assert image.size == (edge, edge)
            assert image.format == fmt
            assert not image.getexif()
            assert not any(k in image.info for k in ("exif", "xmp", "icc_profile", "comment"))
print("PASS HOMEHUB Render decoder startup self-test; upload gate unchanged", flush=True)
