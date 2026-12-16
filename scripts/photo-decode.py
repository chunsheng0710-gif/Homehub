# Restricted decoder candidate. Production upload gate remains locked.
import io
import sys
import resource
import warnings
from PIL import Image, ImageFile, __version__

if __version__ != "13.0.0":
    raise RuntimeError("Unexpected decoder version")
resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
resource.setrlimit(resource.RLIMIT_CPU, (8, 8))
resource.setrlimit(resource.RLIMIT_AS, (256 * 1024 * 1024, 256 * 1024 * 1024))

ImageFile.LOAD_TRUNCATED_IMAGES = False
Image.MAX_IMAGE_PIXELS = 6_553_600
warnings.simplefilter("error", Image.DecompressionBombWarning)
limit = 3 * 1024 * 1024
edge = int(sys.argv[1])
fmt = sys.argv[2]
quality = int(sys.argv[3])
assert edge in (2560, 640) and fmt in ("JPEG", "WEBP") and 1 <= quality <= 100
source = sys.stdin.buffer.read(limit + 1)
if not 0 < len(source) <= limit:
    raise ValueError("input length")
with Image.open(io.BytesIO(source), formats=["JPEG"]) as original:
    if max(original.size) > 2560 or min(original.size) < 1:
        raise ValueError("input dimensions")
    original.load()
    # Never forward metadata: create new RGB pixel buffer.
    clean = Image.new("RGB", original.size)
    clean.paste(original.convert("RGB"))
clean.thumbnail((edge, edge), Image.Resampling.LANCZOS)
output = io.BytesIO()
clean.save(output, format=fmt, quality=quality)
encoded = output.getvalue()
if not 0 < len(encoded) <= limit:
    raise ValueError("output length")
with Image.open(io.BytesIO(encoded)) as result:
    result.load()
    assert not result.getexif()
    assert not any(k in result.info for k in ("exif", "xmp", "icc_profile", "comment"))
sys.stdout.buffer.write(encoded)
