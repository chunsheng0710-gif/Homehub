import {
  searchPublicListings,
  getPublicListing,
  type PublicListing,
  PAGE_SIZE,
} from "@/lib/public-listings";
import { baseSearch, rankListings, type Criterion } from "./search";
import type { Observation } from "./workspace";

export async function runBuyerSearch(criteria: Criterion[]) {
  const filters = baseSearch(criteria);
  const first = await searchPublicListings({ ...filters, page: 1 }, "sale");
  const maxPages = Math.min(10, Math.ceil(first.total / PAGE_SIZE));
  const listings = [...first.listings];
  let stable = true;
  // Bounded request volume. Sequential pages; changing totals or duplicate ids mark partial coverage.
  for (let page = 2; page <= maxPages; page++) {
    const next = await searchPublicListings({ ...filters, page }, "sale");
    if (next.total !== first.total) stable = false;
    listings.push(...next.listings);
  }
  const unique = [...new Map(listings.map((l) => [l.id, l])).values()];
  return {
    ...rankListings(unique, criteria),
    scanned: unique.length,
    total: first.total,
    complete: stable && unique.length === first.total,
  };
}
export async function currentPublicHomes(ids: string[]) {
  const unique = [...new Set(ids)].slice(0, 200);
  const found: PublicListing[] = [];
  const observations: Observation[] = [];
  // Empty rows mean no longer publicly visible, not necessarily sold. Failed reads abort.
  for (let index = 0; index < unique.length; index += 5) {
    const slice = unique.slice(index, index + 5);
    const rows = await Promise.all(slice.map((id) => getPublicListing(id)));
    slice.forEach((id, i) => {
      const l = rows[i];
      if (l) found.push(l);
      observations.push({
        id,
        visible: !!l,
        price: l?.price_twd ?? null,
        updatedAt: l?.updated_at ?? null,
      });
    });
  }
  return { found, observations };
}
