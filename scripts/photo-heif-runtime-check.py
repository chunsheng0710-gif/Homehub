# Synthetic HEIF self-test; no user images, network or persistence of originals.
import io
from pathlib import Path
import resource
import subprocess
import sys
import time
from PIL import Image, TiffImagePlugin, __version__
import pillow_heif

if __version__ != "13.0.0" or pillow_heif.__version__ != "1.9.0":
    raise RuntimeError("Unexpected HEIF decoder versions")
if len(sys.argv) != 4 or sys.argv[3] not in ("build", "startup"):
    raise ValueError("Invalid HEIF self-test arguments")
script, fixture, mode = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
started = time.monotonic()
pillow_heif.register_heif_opener(decode_threads=1)
if mode == "build":
    # Generate a small synthetic startup fixture once at build time.
    small = Image.new("RGB", (672, 672), (85, 120, 160))
    small.save(fixture, format="HEIF", quality=70)
    small.close()
    source = Image.new("RGB", (4032, 3024), (85, 120, 160))
    source.paste((210, 180, 90), (10, 10, 900, 1200))
    exif = Image.Exif()
    r = TiffImagePlugin.IFDRational
    exif[34853] = {1: "N", 2: (r(0), r(0), r(0)), 3: "E", 4: (r(0), r(0), r(0))}
    buf = io.BytesIO()
    source.save(buf, format="HEIF", quality=80, exif=exif, grid_tile_size=512)
    source.close()
    data = buf.getvalue()
    with Image.open(io.BytesIO(data)) as original:
        assert original.getexif().get_ifd(34853)
    dimensions = {2560: (2560, 1920), 640: (640, 480)}
else:
    data = fixture.read_bytes()
    dimensions = {2560: (672, 672), 640: (640, 640)}
for fmt in ("WEBP", "JPEG"):
    for edge, expected in dimensions.items():
        result = subprocess.run(
            [sys.executable, "-I", script, str(edge), fmt, "82"],
            input=data,
            capture_output=True,
            timeout=20,
            check=True,
            env={"LANG": "C.UTF-8"},
        )
        assert 0 < len(result.stdout) <= 3 * 1024 * 1024
        with Image.open(io.BytesIO(result.stdout)) as image:
            image.load()
            assert image.size == expected and image.format == fmt
            assert not image.getexif()
            assert not any(k in image.info for k in ("exif", "xmp", "icc_profile", "comment"))
bad = subprocess.run(
    [sys.executable, "-I", script, "640", "JPEG", "82"],
    input=data[:24],
    capture_output=True,
    timeout=20,
    env={"LANG": "C.UTF-8"},
)
assert bad.returncode != 0 and not bad.stdout
print(
    f"PASS HEIF runtime {mode}; four clean variants; malformed rejected; "
    f"child peak RSS KiB={resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss}; "
    f"elapsed={time.monotonic() - started:.3f}s; upload gate unchanged",
    flush=True,
)
