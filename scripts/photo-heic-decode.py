# Offline candidate only: never called by the production upload endpoint.
import io
import resource
import sys
import warnings

resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
resource.setrlimit(resource.RLIMIT_CPU, (12, 12))
resource.setrlimit(resource.RLIMIT_AS, (384 * 1024 * 1024, 384 * 1024 * 1024))
from PIL import Image, ImageFile, __version__ as pillow_version
import pillow_heif

if pillow_version != "13.0.0" or pillow_heif.__version__ != "1.9.0":
    raise RuntimeError("Unexpected decoder versions")
pillow_heif.options.DISABLE_SECURITY_LIMITS = False
pillow_heif.register_heif_opener(
    decode_threads=1, thumbnails=False, depth_images=False, aux_images=False
)
ImageFile.LOAD_TRUNCATED_IMAGES = False
Image.MAX_IMAGE_PIXELS = 16_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
INPUT_LIMIT = 16 * 1024 * 1024
OUTPUT_LIMIT = 3 * 1024 * 1024


def main():
    if len(sys.argv) != 4:
        raise ValueError("Invalid arguments")
    edge, fmt, quality = int(sys.argv[1]), sys.argv[2], int(sys.argv[3])
    if edge not in (2560, 640) or fmt not in ("JPEG", "WEBP") or not 1 <= quality <= 100:
        raise ValueError("Invalid output options")
    data = sys.stdin.buffer.read(INPUT_LIMIT + 1)
    if not 12 <= len(data) <= INPUT_LIMIT or data[4:8] != b"ftyp":
        raise ValueError("Invalid HEIF input")
    if pillow_heif.get_file_mimetype(data) not in ("image/heic", "image/heif"):
        raise ValueError("Unsupported HEIF type")
    with Image.open(io.BytesIO(data), formats=["HEIF"]) as original:
        if getattr(original, "n_frames", 1) != 1:
            raise ValueError("Multiple images not supported")
        w, h = original.size
        if min(w, h) < 1 or max(w, h) > 8192 or w * h > Image.MAX_IMAGE_PIXELS:
            raise ValueError("Input dimensions")
        original.load()
        # Only fresh RGB pixels are retained, not source info, EXIF or auxiliary items.
        clean = Image.new("RGB", original.size, "white")
        if original.mode == "RGBA":
            clean.paste(original, mask=original.getchannel("A"))
        else:
            clean.paste(original.convert("RGB"))
    clean.thumbnail((edge, edge), Image.Resampling.LANCZOS)
    output = io.BytesIO()
    clean.save(output, format=fmt, quality=quality)
    encoded = output.getvalue()
    if not 0 < len(encoded) <= OUTPUT_LIMIT:
        raise ValueError("Output length")
    with Image.open(io.BytesIO(encoded), formats=[fmt]) as result:
        result.load()
        if (
            result.size != clean.size
            or result.getexif()
            or any(k in result.info for k in ("exif", "xmp", "icc_profile", "comment"))
        ):
            raise ValueError("Unsafe output")
    sys.stdout.buffer.write(encoded)


if __name__ == "__main__":
    main()
