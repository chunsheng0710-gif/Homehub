import { requireAd } from "./ad-credit";
import { listingQrMatrix } from "./listing-qr";
import { createListingShare } from "./listing-share";
import { formatArea, formatLayout } from "./format";
import type { Home } from "./buyer-match";
export const sizes = {
  "IG · Threads": [1080, 1350],
  限時動態: [1080, 1920],
  "LINE 方形": [1080, 1080],
  "A4 直式": [1654, 2339],
} as const;
export const themes = {
  深海軍藍: ["#0b1b32", "#ffffff", "#87cefa"],
  純白建築: ["#ffffff", "#0b1b32", "#24557a"],
  黑金典藏: ["#141414", "#fffaf0", "#e8c987"],
  暖調日光: ["#fff4e5", "#472f26", "#964526"],
  商務曜藍: ["#153654", "#ffffff", "#a5f0e0"],
} as const;
export async function coverId(lid: string) {
  const res = await fetch("/api/listing-photos/" + lid, { cache: "no-store", redirect: "error" });
  if (!res.ok) throw Error("Photo unavailable");
  const { ids } = await res.json();
  if (
    !Array.isArray(ids) ||
    typeof ids[0] !== "string" ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(ids[0])
  )
    throw Error("No cover");
  return ids[0] as string;
}
async function loadPhoto(lid: string, id: string) {
  const res = await fetch("/api/listing-photos/" + lid + "/" + id + "/main", {
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) throw Error("Cover unavailable");
  const data = await res.blob();
  if (!["image/webp", "image/jpeg", "image/png"].includes(data.type) || data.size > 3 * 1024 * 1024)
    throw Error("Unsupported photo");
  const url = URL.createObjectURL(data);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function poster(
  h: Home & { ad_credit?: unknown },
  _name: string | null,
  theme: keyof typeof themes,
  format: keyof typeof sizes,
  photo: string | null,
) {
  const credit = requireAd(h.ad_credit);
  const [bg, ink, accent] = themes[theme];
  const [w, height] = sizes[format];
  const img = photo ? await loadPhoto(h.id, photo) : null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  const s = w / 1080,
    H = height / s;
  ctx.scale(s, s);
  function box(color: string, x: number, y: number, width: number, h: number) {
    ctx!.fillStyle = color;
    ctx!.fillRect(x, y, width, h);
  }
  function line(text: string, x: number, y: number, size: number, color: string = ink, max = 950) {
    ctx!.font = "600 " + size + "px sans-serif";
    ctx!.fillStyle = color;
    ctx!.fillText(text, x, y, max);
  }
  box(bg, 0, 0, 1080, H);
  const safe = H > 1700 ? 185 : 0;
  line("A R E L V O N I   /   寓序里", 64, safe + 88, 36);
  line(h.transaction_type === "sale" ? "出售" : "出租", 920, safe + 88, 38, accent);
  const y = safe + 136,
    base = H - 540 - safe;
  if (img) {
    const ratio = Math.max(1080 / img.naturalWidth, (base - y) / img.naturalHeight);
    const sw = 1080 / ratio,
      sh = (base - y) / ratio;
    ctx.drawImage(
      img,
      (img.naturalWidth - sw) / 2,
      (img.naturalHeight - sh) / 2,
      sw,
      sh,
      0,
      y,
      1080,
      base - y,
    );
  } else {
    box(accent, 64, y, 952, 3);
    line(h.city + "  /  " + h.district, 64, (base + y) / 2 - 12, 84);
    line("家的選擇，不止一種。", 64, (base + y) / 2 + 83, 38, accent);
  }
  line(img ? h.city + " · " + h.district : "PROPERTY   /   物件資訊", 64, base + 85, 40, accent);
  const price =
    h.transaction_type === "sale"
      ? (h.price_twd / 10000).toLocaleString("zh-TW", { maximumFractionDigits: 4 }) + " 萬元"
      : "NT$ " + h.price_twd.toLocaleString("zh-TW") + " / 月";
  line(price, 64, base + 180, 70, ink, 656);
  const layout =
    h.bedrooms + h.living_rooms + h.bathrooms > 0 &&
    [h.bedrooms, h.living_rooms, h.bathrooms].every((x) => x != null)
      ? formatLayout(h.bedrooms, h.living_rooms, h.bathrooms)
      : "格局未提供";
  line(formatArea(h.area_ping) + "   ·   " + layout, 64, base + 251, 38, ink, 650);
  credit.forEach((v, i) => line(v, 64, base + 307 + 46 * i, 32, ink, i < 3 ? 650 : 950));
  const matrix = listingQrMatrix(createListingShare(h).url);
  ctx.resetTransform();
  const cell = Math.floor((260 * s) / 41),
    x = Math.round(758 * s),
    top = Math.round((base + 115) * s);
  box("#ffffff", x, top, 41 * cell, 41 * cell);
  matrix.forEach((row, j) =>
    row.forEach((on, i) => {
      if (on) box("#000000", x + (4 + i) * cell, top + (4 + j) * cell, cell, cell);
    }),
  );
  try {
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error("PNG"))), "image/png"),
    );
  } finally {
    canvas.width = canvas.height = 0;
  }
}
