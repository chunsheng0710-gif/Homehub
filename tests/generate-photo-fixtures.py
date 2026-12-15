# Generate synthetic pixel data and real encoded JPEG/WebP using Pillow.
# GPS coordinates are fictional test values (0,0), never user data.
from pathlib import Path
from PIL import Image, TiffImagePlugin
import sys

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
im = Image.new("RGB", (2560, 1440), (113, 156, 192))
im.paste((220, 170, 95), (100, 100, 1400, 1100))
exif = Image.Exif()
r = TiffImagePlugin.IFDRational
exif[34853] = {1: "N", 2: (r(0), r(0), r(0)), 3: "E", 4: (r(0), r(0), r(0))}
im.save(out / "gps.jpg", exif=exif, quality=85)
im.save(out / "gps.webp", exif=exif, quality=85)
for name in ("gps.jpg", "gps.webp"):
    with Image.open(out / name) as src:
        src.load()
        assert src.getexif().get_ifd(34853)
        # Fresh pixel buffer: do not propagate source image.info.
        clean = Image.new("RGB", src.size)
        clean.paste(src.convert("RGB"))
        if name == "gps.jpg":
            for edge in (2560, 640):
                variant = clean.copy()
                variant.thumbnail((edge, edge))
                for ext in ("jpg", "webp"):
                    path = out / f"{edge}.{ext}"
                    variant.save(path, quality=82)
                    with Image.open(path) as check:
                        check.load()
                        assert max(check.size) == edge
                        assert not check.getexif()
                        assert "exif" not in check.info
print("PASS: real JPEG/WebP encoding, GPS fixtures and metadata-free variants")
