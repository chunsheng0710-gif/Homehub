// URL search params for /buy and /rent. Unknown or invalid values are dropped,
// so a shared or hand-edited link never breaks the page.
import { normalizeCity } from "@/lib/location";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import type {
  DistrictId,
  ListingFilters,
  PropertyType,
  SortOption,
  TransactionType,
} from "@/types/listing";

export interface SearchParams {
  city?: string | undefined;
  page?: number | undefined;
  district?: string | undefined;
  type?: string | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  minArea?: number | undefined;
  maxArea?: number | undefined;
  beds?: number | undefined;
  q?: string | undefined;
  sort?: string | undefined;
}

const SORTS: SortOption[] = ["latest", "price_asc", "price_desc", "area_desc"];

function num(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
function str(v: unknown): string | undefined {
  return typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : undefined;
}

export function validateSearchParams(raw: Record<string, unknown>): SearchParams {
  const out: SearchParams = {};
  const district = str(raw["district"]);
  const location = /^[\p{L}\p{N} -]{1,50}$/u;
  const city = str(raw["city"]);
  if (city && location.test(city)) out.city = normalizeCity(city);
  if (district && location.test(district)) out.district = district;
  const page = num(raw["page"]);
  if (page !== undefined && Number.isInteger(page) && page >= 1 && page <= 10000) out.page = page;
  const type = str(raw["type"]);
  if (type && Object.hasOwn(PROPERTY_TYPE_NAMES, type)) out.type = type;
  const sort = str(raw["sort"]);
  if (sort && (SORTS as string[]).includes(sort)) out.sort = sort;
  const q = str(raw["q"]);
  if (q) out.q = q.slice(0, 50);
  for (const k of ["minPrice", "maxPrice", "minArea", "maxArea", "beds"] as const) {
    const n = num(raw[k]);
    if (n !== undefined && n <= (k === "beds" ? 100 : k.includes("Area") ? 100000 : 100000000000))
      out[k] = k === "beds" || k.includes("Price") ? Math.trunc(n) : n;
  }
  return out;
}

export function toFilters(s: SearchParams, transactionType: TransactionType): ListingFilters {
  return {
    transactionType,
    districtId: s.district as DistrictId | undefined,
    propertyType: s.type as PropertyType | undefined,
    minPrice: s.minPrice,
    maxPrice: s.maxPrice,
    minArea: s.minArea,
    maxArea: s.maxArea,
    minBedrooms: s.beds,
    keyword: s.q,
    sort: (s.sort as SortOption | undefined) ?? "latest",
  };
}

/** Number of active filters, excluding sort. */
export function activeFilterCount(s: SearchParams): number {
  return (
    ["city", "district", "type", "minPrice", "maxPrice", "minArea", "maxArea", "beds", "q"] as const
  ).filter((k) => s[k] !== undefined).length;
}

// A detail opened from search can return using browser history (including restored scroll).
// Direct links and new tabs instead use the validated URL filters.
declare module "@tanstack/react-router" {
  interface HistoryState {
    productSearchOrigin?: boolean;
  }
}
