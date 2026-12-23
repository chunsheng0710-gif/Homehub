// Normalized official completed-sale records only; never mix asking prices with sales.
export type MarketSale = {
  county: string;
  district: string;
  buildingType: string;
  date: string;
  price: number;
  areaM2: number;
  parking: "none" | "separate" | "unknown";
  parkingPrice?: number;
  parkingAreaM2?: number;
  special: boolean;
};

export type MarketFilter = {
  county: string;
  district: string;
  buildingType: string;
  from: string;
  to: string;
};

const M2_PER_PING = 400 / 121;

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function summarizeMarketSales(
  rows: readonly MarketSale[],
  filter: MarketFilter,
  updatedAt: string,
) {
  if (
    !filter.county ||
    !filter.district ||
    !filter.buildingType ||
    ![filter.from, filter.to, updatedAt].every(validDate) ||
    filter.from > filter.to
  ) {
    throw new RangeError("Invalid market scope");
  }

  let totalPrice = 0;
  let totalArea = 0;
  let excluded = 0;
  const prices: number[] = [];
  for (const row of rows) {
    if (
      row.county !== filter.county ||
      row.district !== filter.district ||
      row.buildingType !== filter.buildingType
    ) {
      continue;
    }
    if (validDate(row.date) && (row.date < filter.from || row.date > filter.to)) continue;
    let price = row.price;
    let area = row.areaM2;
    if (row.parking === "separate") {
      const p = row.parkingPrice;
      const a = row.parkingAreaM2;
      if (
        p === undefined ||
        a === undefined ||
        !Number.isFinite(p) ||
        !Number.isFinite(a) ||
        p < 0 ||
        a <= 0
      ) {
        excluded++;
        continue;
      }
      price -= p;
      area -= a;
    }
    if (
      !validDate(row.date) ||
      row.special !== false ||
      (row.parking !== "none" && row.parking !== "separate") ||
      !Number.isFinite(price) ||
      !Number.isFinite(area) ||
      price <= 0 ||
      area < 1
    ) {
      excluded++;
      continue;
    }
    totalPrice += price;
    totalArea += area;
    prices.push((price / area) * M2_PER_PING);
  }
  prices.sort((a, b) => a - b);
  const count = prices.length;
  const mid = Math.floor(count / 2);
  return {
    source: "內政部不動產成交案件實際資訊資料供應系統",
    sourceUrl: "https://data.gov.tw/dataset/77051",
    updatedAt,
    filter: { ...filter },
    sampleCount: count,
    excludedCount: excluded,
    weightedMeanPerPing: count ? (totalPrice / totalArea) * M2_PER_PING : null,
    medianPerPing: count
      ? count % 2
        ? prices[mid]!
        : (prices[mid - 1]! + prices[mid]!) / 2
      : null,
  };
}
