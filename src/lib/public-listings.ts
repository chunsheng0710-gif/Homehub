import { listingIdFromRef } from "./listing-reference";
import {
  citySearchValues,
  districtSearchValues,
  isValidSearchLocation,
  normalizeDistrict,
} from "@/lib/location";
import { supabase } from "@/integrations/supabase/client";
import { DISTRICTS, PROPERTY_TYPE_NAMES } from "@/data/districts";
import type { Database } from "@/integrations/supabase/types";
import { validateSearchParams, type SearchParams } from "@/lib/search-params";
import type { TransactionType } from "@/types/listing";

export type PublicListing = Database["public"]["Views"]["public_property_listings"]["Row"] & {
  ad_credit?: unknown;
};
export const PAGE_SIZE = 20;
export const MAX_PAGE = 10000;
export const PUBLIC_COLUMNS =
  "id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description,published_at,updated_at,ad_credit" as const;

export function publicSearchPlan(raw: SearchParams, mode: TransactionType, limit = PAGE_SIZE) {
  const s = validateSearchParams(raw as Record<string, unknown>);
  const page = Math.min(MAX_PAGE, Math.max(1, s.page ?? 1));
  const size = Math.min(PAGE_SIZE, Math.max(1, Math.trunc(limit) || PAGE_SIZE));
  const legacy = DISTRICTS.find((d) => d.id === s.district);
  const district = legacy?.name ?? (s.district ? normalizeDistrict(s.district) : undefined);
  const city = s.city ?? (legacy ? "台中市" : undefined);
  const sort = s.sort ?? "latest";
  const column =
    sort === "area_desc" ? "area_ping" : sort === "latest" ? "published_at" : "price_twd";
  return {
    ...s,
    city,
    district,
    mode,
    invalidLocation: !isValidSearchLocation(s.city, s.district),
    page,
    size,
    from: (page - 1) * size,
    to: page * size - 1,
    column,
    ascending: sort === "price_asc",
  };
}

export async function searchPublicListings(
  raw: SearchParams,
  mode: TransactionType,
  limit = PAGE_SIZE,
  signal?: AbortSignal,
) {
  const p = publicSearchPlan(raw, mode, limit);
  if (p.invalidLocation) return { listings: [], total: 0, page: p.page, size: p.size };
  let q = supabase
    .from("public_property_listings")
    .select(PUBLIC_COLUMNS, { count: "exact" })
    .eq("transaction_type", mode);
  if (p.city) q = q.in("city", citySearchValues(p.city));
  if (p.district) {
    const names = districtSearchValues(p.district);
    q = names.length === 1 ? q.eq("district", p.district) : q.in("district", names);
  }
  if (p.type && Object.hasOwn(PROPERTY_TYPE_NAMES, p.type))
    q = q.eq("property_type", p.type as PublicListing["property_type"]);
  if (p.minPrice !== undefined) q = q.gte("price_twd", p.minPrice);
  if (p.maxPrice !== undefined) q = q.lte("price_twd", p.maxPrice);
  if (p.minArea !== undefined) q = q.gte("area_ping", p.minArea);
  if (p.maxArea !== undefined) q = q.lte("area_ping", p.maxArea);
  if (p.beds !== undefined) q = q.gte("bedrooms", p.beds);
  // Literal title search: no user-supplied PostgREST expression or wildcard.
  const id = p.q && listingIdFromRef(p.q);
  if (id) q = q.eq("id", id);
  else if (p.q) q = q.ilike("title", "%" + p.q.replace(/[\\%_*]/g, "\\$&") + "%");
  if (signal) q = q.abortSignal(signal);
  const result = await q
    .order(p.column, { ascending: p.ascending, nullsFirst: false })
    .order("id", { ascending: true })
    .range(p.from, p.to)
    .overrideTypes<PublicListing[], { merge: false }>();
  if (result.error || result.count === null) throw new Error("公開物件查詢失敗");
  return { listings: result.data ?? [], total: result.count, page: p.page, size: p.size };
}

export function isPublicListingId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function getPublicListing(
  id: string,
  signal?: AbortSignal,
): Promise<PublicListing | null> {
  if (!isPublicListingId(id)) return null;
  const query = supabase.from("public_property_listings").select(PUBLIC_COLUMNS).eq("id", id);
  const result = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  if (result.error) throw new Error("公開物件載入失敗");
  return result.data as unknown as PublicListing | null;
}
