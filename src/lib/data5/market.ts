// Read-only adapter over the existing, reviewed official historical snapshot.
// Never combine sale/rental/asking-price populations or pool published medians.
import lock from "@/data/history-lock.json";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { normalizeCity, normalizeDistrict } from "@/lib/location";
import { historyQuery, type Stats } from "@/lib/history-query";

export const MARKET_SOURCE = {
  provider: "內政部地政司",
  dataset: lock.dataset,
  license: lock.license,
  retrieved: lock.retrieved,
  cutoff: lock.cutoff,
  minimum: lock.minimum,
  version: "national-sales-" + lock.retrieved + "-" + lock.cutoff,
  population: "已成交買賣：房地、單一建物、去除特殊交易及無法拆分車位價格案件",
} as const;

export type MarketScope = { city: string; district: string | null; type: number };
export function marketScope(city: string, district: string | null, type = 0): MarketScope | null {
  const c = normalizeCity(city);
  const d = district === null ? null : normalizeDistrict(district);
  if (
    !ADMINISTRATIVE_CITIES.includes(c) ||
    (d !== null && !districtsForCity(c).includes(d)) ||
    !Number.isInteger(type) ||
    type < 0 ||
    type >= lock.types.length
  )
    return null;
  return { city: c, district: d, type };
}

function validStats(s: Stats | undefined): s is Stats {
  return (
    Array.isArray(s) &&
    s.length === 4 &&
    s.every((x) => Number.isSafeInteger(x) && x > 0) &&
    s[0] >= lock.minimum
  );
}

// Cache only immutable, versioned public aggregates. Bounded LRU, no listings or private rows.
type CityHistory = Awaited<ReturnType<ReturnType<typeof historyQuery>["queryFn"]>>;
const cityCache = new Map<string, Promise<CityHistory>>();
function cityHistory(city: string) {
  const existing = cityCache.get(city);
  if (existing) {
    cityCache.delete(city);
    cityCache.set(city, existing);
    return existing;
  }
  const value = historyQuery(city)
    .queryFn()
    .catch((error) => {
      if (cityCache.get(city) === value) cityCache.delete(city);
      throw error;
    });
  cityCache.set(city, value);
  if (cityCache.size > 4) cityCache.delete(cityCache.keys().next().value!);
  return value;
}

export async function marketReport(scope: MarketScope) {
  const normalized = marketScope(scope.city, scope.district, scope.type);
  if (!normalized) throw new RangeError("Invalid market scope");
  const city = await cityHistory(normalized.city);
  const data = city[normalized.district ?? "*"]?.[String(normalized.type)] ?? {};
  const cutoffYear = Number(lock.cutoff.slice(0, 4));
  const years = Array.from({ length: cutoffYear - 2012 + 1 }, (_, i) => {
    const year = 2012 + i;
    const stats = data[String(year)];
    return {
      year,
      partialYear: year === 2012 || (year === cutoffYear && !lock.cutoff.endsWith("-12-31")),
      status: validStats(stats) ? ("available" as const) : ("insufficient-or-unavailable" as const),
      sampleCount: validStats(stats) ? stats[0] : null,
      medianPerPing: validStats(stats) ? stats[1] : null,
      weightedMeanPerPing: validStats(stats) ? stats[2] : null,
      medianTotalTwd: validStats(stats) ? stats[3] : null,
      distribution: null, // existing reviewed snapshot has no quantiles; never infer them
    };
  });
  return {
    scope: normalized,
    transaction: "completed-sale" as const,
    buildingType: lock.types[normalized.type],
    source: MARKET_SOURCE,
    years,
    comparable: "同縣市／行政區、住宅類型與完整年度；不與開價或租賃混合",
  };
}

export function comparableChange(
  a: Awaited<ReturnType<typeof marketReport>>,
  b: Awaited<ReturnType<typeof marketReport>>,
  yearA: number,
  yearB: number,
) {
  if (a.source.version !== b.source.version || a.scope.type !== b.scope.type) return null;
  // Compare the same region over complete years, or peers at the same time and geography level.
  const sameArea = a.scope.city === b.scope.city && a.scope.district === b.scope.district;
  if (!sameArea && (yearA !== yearB || (a.scope.district === null) !== (b.scope.district === null)))
    return null;
  const x = a.years.find((y) => y.year === yearA);
  const y = b.years.find((y) => y.year === yearB);
  if (!x?.medianPerPing || !y?.medianPerPing || x.partialYear || y.partialYear) return null;
  return (y.medianPerPing / x.medianPerPing - 1) * 100;
}

export async function reportAreas() {
  const rows: MarketScope[] = [];
  // All 22 snapshots total <1 MiB on disk; load sequentially to bound work.
  for (const city of ADMINISTRATIVE_CITIES) {
    const data = await cityHistory(city);
    for (const district of [null, ...districtsForCity(city)]) {
      const years = data[district ?? "*"]?.["0"];
      if (years && Object.values(years).some(validStats)) rows.push({ city, district, type: 0 });
    }
  }
  return rows;
}

export function marketPath(s: Pick<MarketScope, "city" | "district">): string {
  return (
    "/market-report/" +
    encodeURIComponent(s.city) +
    (s.district === null ? "" : "/" + encodeURIComponent(s.district))
  );
}
