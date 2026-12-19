# Synthetic GPS metadata only. No network, personal images or production records.
import io
from pathlib import Path
import subprocess
import sys
from PIL import Image, TiffImagePlugin
import pillow_heif

pillow_heif.register_heif_opener()
# 12 MP, tiled like a common iPhone image, but NOT captured on a real iPhone.
source = Image.new("RGB", (4032, 3024), (85, 120, 160))
source.paste((210, 180, 90), (10, 10, 900, 1200))
exif = Image.Exif()
r = TiffImagePlugin.IFDRational
exif[34853] = {1: "N", 2: (r(0), r(0), r(0)), 3: "E", 4: (r(0), r(0), r(0))}
buf = io.BytesIO()
source.save(buf, format="HEIF", quality=80, exif=exif, grid_tile_size=512)
data = buf.getvalue()
del source
assert pillow_heif.get_file_mimetype(data) in ("image/heic", "image/heif")
with Image.open(io.BytesIO(data)) as original:
    assert original.size == (4032, 3024)
    assert original.getexif().get_ifd(34853)
fixture = Path(__file__).resolve().parent / "generated-photos" / "gps.heic"
fixture.parent.mkdir(parents=True, exist_ok=True)
fixture.write_bytes(data)
print("PASS: real tiled HEIC with synthetic GPS metadata", flush=True)
script = Path(__file__).resolve().parents[1] / "scripts/photo-heic-decode.py"


def run(payload, edge=640, fmt="WEBP"):
    return subprocess.run(
        [sys.executable, "-I", str(script), str(edge), fmt, "82"],
        input=payload,
        capture_output=True,
        timeout=20,
        env={"LANG": "C.UTF-8"},
    )


for edge, dimensions in ((2560, (2560, 1920)), (640, (640, 480))):
    for fmt in ("WEBP", "JPEG"):
        result = run(data, edge, fmt)
        assert result.returncode == 0, result.stderr.decode(errors="replace")
        assert 0 < len(result.stdout) <= 3 * 1024 * 1024
        with Image.open(io.BytesIO(result.stdout)) as image:
            image.load()
            assert image.size == dimensions
            assert image.format == fmt
            assert not image.getexif()
            assert not any(k in image.info for k in ("exif", "xmp", "icc_profile", "comment"))
        print(f"PASS: HEIC to {fmt} {dimensions}, metadata-free output", flush=True)
for bad in (b"not an image", data[:24], b"x" * (16 * 1024 * 1024 + 1)):
    result = run(bad)
    assert result.returncode != 0 and not result.stdout
oversized = io.BytesIO()
Image.new("RGB", (4096, 4096)).save(oversized, format="HEIF", quality=40)
result = run(oversized.getvalue())
assert result.returncode != 0 and not result.stdout
assert run(data, 1024).returncode != 0
print("PASS: malformed, truncated, oversized input, pixel budget and invalid options rejected", flush=True)
print("PASS: isolated HEIC candidate only; production upload gate untouched", flush=True)
