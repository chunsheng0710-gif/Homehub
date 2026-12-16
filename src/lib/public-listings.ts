import { citySearchValues } from "@/lib/location";
import { supabase } from "@/integrations/supabase/client";
import { DISTRICTS, PROPERTY_TYPE_NAMES } from "@/data/districts";
import type { Database } from "@/integrations/supabase/types";
import { validateSearchParams, type SearchParams } from "@/lib/search-params";
import type { TransactionType } from "@/types/listing";

export type PublicListing = Database["public"]["Views"]["public_property_listings"]["Row"];
export const PAGE_SIZE = 20;
export const MAX_PAGE = 10000;
export const PUBLIC_COLUMNS =
  "id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description,published_at,updated_at,main_area_ping,ancillary_area_ping,shared_area_ping,parking_area_ping,management_fee_monthly,deposit_months,minimum_lease_months,pets_allowed,smoking_allowed" as const;

// PostgREST selects optional legacy fields as explicit undefined; normalize at the boundary.
type DetailKey =
  | "main_area_ping"
  | "ancillary_area_ping"
  | "shared_area_ping"
  | "parking_area_ping"
  | "management_fee_monthly"
  | "deposit_months"
  | "minimum_lease_months"
  | "pets_allowed"
  | "smoking_allowed";
type ListingWire = Omit<PublicListing, DetailKey> & {
  [K in DetailKey]?: PublicListing[K] | undefined;
};

function normalizeListing(row: ListingWire): PublicListing {
  return {
    ...row,
    main_area_ping: row.main_area_ping ?? null,
    ancillary_area_ping: row.ancillary_area_ping ?? null,
    shared_area_ping: row.shared_area_ping ?? null,
    parking_area_ping: row.parking_area_ping ?? null,
    management_fee_monthly: row.management_fee_monthly ?? null,
    deposit_months: row.deposit_months ?? null,
    minimum_lease_months: row.minimum_lease_months ?? null,
    pets_allowed: row.pets_allowed ?? null,
    smoking_allowed: row.smoking_allowed ?? null,
  };
}

export function publicSearchPlan(raw: SearchParams, mode: TransactionType, limit = PAGE_SIZE) {
  const s = validateSearchParams(raw as Record<string, unknown>);
  const page = Math.min(MAX_PAGE, Math.max(1, s.page ?? 1));
  const size = Math.min(PAGE_SIZE, Math.max(1, Math.trunc(limit) || PAGE_SIZE));
  const legacy = DISTRICTS.find((d) => d.id === s.district);
  const district = legacy?.name ?? s.district;
  const city = s.city ?? (legacy ? "台中市" : undefined);
  const sort = s.sort ?? "latest";
  const column =
    sort === "area_desc" ? "area_ping" : sort === "latest" ? "published_at" : "price_twd";
  return {
    ...s,
    city,
    district,
    mode,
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
) {
  const p = publicSearchPlan(raw, mode, limit);
  let q = supabase
    .from("public_property_listings")
    .select(PUBLIC_COLUMNS, { count: "exact" })
    .eq("transaction_type", mode);
  if (p.city) q = q.in("city", citySearchValues(p.city));
  if (p.district) q = q.eq("district", p.district);
  if (p.type && Object.hasOwn(PROPERTY_TYPE_NAMES, p.type))
    q = q.eq("property_type", p.type as PublicListing["property_type"]);
  if (p.minPrice !== undefined) q = q.gte("price_twd", p.minPrice);
  if (p.maxPrice !== undefined) q = q.lte("price_twd", p.maxPrice);
  if (p.minArea !== undefined) q = q.gte("area_ping", p.minArea);
  if (p.maxArea !== undefined) q = q.lte("area_ping", p.maxArea);
  if (p.beds !== undefined) q = q.gte("bedrooms", p.beds);
  // Literal title search: no user-supplied PostgREST expression or wildcard.
  if (p.q) q = q.ilike("title", "%" + p.q.replace(/[\\%_*]/g, "\\$&") + "%");
  const result = await q
    .order(p.column, { ascending: p.ascending, nullsFirst: false })
    .order("id", { ascending: true })
    .range(p.from, p.to);
  if (result.error || result.count === null) throw new Error("公開物件查詢失敗");
  return {
    listings: (result.data ?? []).map(normalizeListing),
    total: result.count,
    page: p.page,
    size: p.size,
  };
}

export function isPublicListingId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function getPublicListing(id: string): Promise<PublicListing | null> {
  if (!isPublicListingId(id)) return null;
  const result = await supabase
    .from("public_property_listings")
    .select(PUBLIC_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (result.error) throw new Error("公開物件載入失敗");
  return result.data ? normalizeListing(result.data) : null;
}
