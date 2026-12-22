import { z } from "zod";
import { isValidSearchLocation } from "@/lib/location";

const owner = z.string().uuid();
const listing = z.string().uuid();
const location = z.string().regex(/^[\p{L}\p{N} -]{1,50}$/u);
export const workspaceOwner = z.object({ expectedOwner: owner }).strict();
export const favoriteInput = workspaceOwner.extend({ listingId: listing, save: z.boolean() });
export const viewInput = workspaceOwner.extend({ listingId: listing });
export const removeSearchInput = workspaceOwner.extend({ searchId: z.string().uuid() });

export const savedFilters = z
  .object({
    city: location.optional(),
    district: location.optional(),
    q: z.string().min(1).max(50).optional(),
    type: z.enum(["apartment", "elevator_building", "townhouse", "walkup", "studio"]).optional(),
    sort: z.enum(["latest", "price_asc", "price_desc", "area_desc"]).optional(),
    minPrice: z.number().int().min(0).max(100000000000).optional(),
    maxPrice: z.number().int().min(0).max(100000000000).optional(),
    minArea: z.number().min(0).max(100000).optional(),
    maxArea: z.number().min(0).max(100000).optional(),
    beds: z.number().int().min(0).max(100).optional(),
  })
  .strict()
  .refine(
    (s) =>
      (s.minPrice === undefined || s.maxPrice === undefined || s.minPrice <= s.maxPrice) &&
      (s.minArea === undefined || s.maxArea === undefined || s.minArea <= s.maxArea),
    "搜尋範圍不正確",
  )
  .refine((s) => isValidSearchLocation(s.city, s.district), "縣市與行政區不符");

export const saveSearchInput = workspaceOwner.extend({
  label: z.string().trim().min(1).max(80),
  mode: z.enum(["sale", "rent"]),
  filters: savedFilters,
});

export function workspaceQueryKey(userId: string) {
  return ["private", userId, "workspace"] as const;
}

export function joinVisibleReferences<T extends { listing_id: string }, L extends { id: string }>(
  references: T[],
  listings: L[],
) {
  const visible = new Map(listings.map((l) => [l.id, l]));
  return references.map((reference) => ({
    reference,
    listing: visible.get(reference.listing_id) ?? null,
  }));
}
