import { requireAd } from "./ad-credit";
import { listingQrMatrix } from "@/lib/listing-qr";
import { createListingShare } from "@/lib/listing-share";
import type { PublicListing } from "@/lib/public-listings";
import { formatArea, formatPrice } from "@/lib/format";

export function createListingShareImage(listing: PublicListing): string {
  const { url } = createListingShare(listing);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#142942";
  ctx.fillRect(0, 0, 1080, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 64px sans-serif";
  ctx.fillText("ARELVONI 寓序里", 64, 110, 952);
  ctx.font = "40px sans-serif";
  ctx.fillText(listing.transaction_type === "rent" ? "出租物件" : "出售物件", 64, 200);
  ctx.font = "bold 64px sans-serif";
  ctx.fillText(listing.city + listing.district, 64, 296, 952);
  ctx.font = "bold 72px sans-serif";
  ctx.fillText(formatPrice(listing.price_twd, listing.transaction_type), 64, 390, 952);
  ctx.font = "40px sans-serif";
  ctx.fillText(formatArea(listing.area_ping), 64, 460, 952);
  const matrix = listingQrMatrix(url);
  const cell = 11;
  const x = 64;
  const y = 520;
  ctx.fillRect(x, y, 41 * cell, 41 * cell);
  ctx.fillStyle = "#000000";
  matrix.forEach((row, j) =>
    row.forEach((dark, i) => {
      if (dark) ctx.fillRect(x + (i + 4) * cell, y + (j + 4) * cell, cell, cell);
    }),
  );
  ctx.fillStyle = "#ffffff";
  ctx.font = "36px sans-serif";
  ctx.fillText("掃碼查看物件", 560, 660, 450);
  ctx.font = "28px sans-serif";
  ctx.fillText("資訊及狀態以網站為準", 560, 720, 450);
  ctx.fillText("不含私人聯絡資料", 560, 765, 450);
  ctx.font = "bold 31px sans-serif";
  requireAd(listing.ad_credit).forEach((label, i) => ctx.fillText(label, 64, 1020 + i * 48, 952));
  return canvas.toDataURL("image/png");
}
