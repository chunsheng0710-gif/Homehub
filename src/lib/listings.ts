// Data access layer. Today it reads fictional sample data; later only this file
// switches to Lovable Cloud (Supabase) queries, and the UI stays the same.
import { SAMPLE_LISTINGS } from "@/data/listings";
import { AGENTS } from "@/data/agents";
import { DISTRICTS, CITY_NAMES } from "@/data/districts";
import type { Agent, Listing, ListingFilters } from "@/types/listing";

export async function searchListings(filters: ListingFilters = {}): Promise<Listing[]> {
  const f = filters;
  const kw = f.keyword?.trim().toLowerCase();
  let rows = SAMPLE_LISTINGS.filter(
    (l) =>
      (!f.transactionType || l.transactionType === f.transactionType) &&
      (!f.districtId || l.districtId === f.districtId) &&
      (!f.propertyType || l.propertyType === f.propertyType) &&
      (f.minPrice === undefined || l.price >= f.minPrice) &&
      (f.maxPrice === undefined || l.price <= f.maxPrice) &&
      (f.minArea === undefined || l.areaPing >= f.minArea) &&
      (f.maxArea === undefined || l.areaPing <= f.maxArea) &&
      (f.minBedrooms === undefined || l.bedrooms >= f.minBedrooms) &&
      (!kw || `${l.title}${l.streetLabel}${locationLabel(l)}`.toLowerCase().includes(kw)) &&
      (!f.featuredOnly || l.featured),
  );
  if (f.sort) {
    const by: Record<string, (a: Listing, b: Listing) => number> = {
      latest: (a, b) => b.listedAt.localeCompare(a.listedAt),
      price_asc: (a, b) => a.price - b.price,
      price_desc: (a, b) => b.price - a.price,
      area_desc: (a, b) => b.areaPing - a.areaPing,
    };
    const cmp = by[f.sort];
    if (cmp) rows = [...rows].sort(cmp);
  }
  if (f.limit) rows = rows.slice(0, f.limit);
  return rows;
}

export async function getListing(id: string): Promise<Listing | null> {
  return SAMPLE_LISTINGS.find((l) => l.id === id) ?? null;
}

export function getAgent(id: string): Agent | undefined {
  return AGENTS.find((a) => a.id === id);
}

export function locationLabel(l: Listing): string {
  const d = DISTRICTS.find((x) => x.id === l.districtId);
  return `${CITY_NAMES[l.cityId]}${d?.name ?? ""}・${l.streetLabel}`;
}
