# Synthetic photos only. No user photos or production network.
from pathlib import Path
from PIL import Image
import sys

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
im = Image.new("RGB", (4032, 3024), (50, 90, 130))
im.paste((200, 160, 60), (0, 0, 2000, 1500))
im.save(out / "mobile-large.jpg", quality=90)
exif = Image.Exif()
exif[274] = 6
im.save(out / "mobile-oriented.jpg", quality=90, exif=exif)
alpha = Image.new("RGBA", (1280, 960), (0, 0, 0, 0))
alpha.paste((200, 80, 60, 255), (300, 200, 900, 700))
alpha.save(out / "mobile-alpha.png")
# Invalid header with an intentionally excessive pixel count. Must be rejected before decoding.
data = bytearray((out / "mobile-alpha.png").read_bytes()[:64])
data[16:20] = (50000).to_bytes(4, "big")
data[20:24] = (50000).to_bytes(4, "big")
(out / "mobile-huge-header.png").write_bytes(data)
