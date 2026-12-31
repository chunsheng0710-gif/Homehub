import { requireAd } from "./ad-credit";
import { formatArea, formatPrice } from "@/lib/format";
import { isPublicListingId, type PublicListing } from "@/lib/public-listings";

const publicOrigin = "https://arelvoni.onrender.com";

export function createListingShare(
  listing: Pick<
    PublicListing,
    "id" | "transaction_type" | "city" | "district" | "price_twd" | "area_ping" | "ad_credit"
  >,
) {
  if (!isPublicListingId(listing.id)) throw new Error("Invalid public listing ID");
  const url = new URL("/property/" + listing.id, publicOrigin).href;
  const title = listing.transaction_type === "sale" ? "出售物件" : "出租物件";
  const text = [
    "ARELVONI 寓序里｜" + title,
    ...requireAd(listing.ad_credit),
    listing.city + listing.district,
    formatPrice(listing.price_twd, listing.transaction_type) + "｜" + formatArea(listing.area_ping),
    "實際物件狀態與資訊請以公開頁面為準：",
    url,
  ].join("\n");
  return { url, text };
}
