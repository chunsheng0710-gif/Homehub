import { describe, expect, it } from "vitest";
import { summarizeMarketSales, type MarketSale } from "./market-sales";

const filter = {
  county: "臺中市",
  district: "西屯區",
  buildingType: "住宅大樓",
  from: "2026-01-01",
  to: "2026-12-31",
};
const updated = "2026-12-21";
// Synthetic fixtures are used exclusively in unit tests.
const sale: MarketSale = {
  county: filter.county,
  district: filter.district,
  buildingType: filter.buildingType,
  date: "2026-06-01",
  price: 3000000,
  areaM2: 100,
  parking: "none",
  special: false,
};

describe("official sale statistics", () => {
  it("distinguishes area-weighted mean from transaction median", () => {
    const result = summarizeMarketSales(
      [sale, { ...sale, price: 12000000, areaM2: 200 }],
      filter,
      updated,
    );
    expect(result.sampleCount).toBe(2);
    expect(result.weightedMeanPerPing).toBeCloseTo((50000 * 400) / 121);
    expect(result.medianPerPing).toBeCloseTo((45000 * 400) / 121);
    expect(result.updatedAt).toBe(updated);
  });

  it("subtracts separately reported parking price and area", () => {
    const result = summarizeMarketSales(
      [{ ...sale, parking: "separate", parkingPrice: 600000, parkingAreaM2: 20 }],
      filter,
      updated,
    );
    expect(result.weightedMeanPerPing).toBeCloseTo((30000 * 400) / 121);
  });

  it("excludes invalid, special and inseparable parking records", () => {
    const result = summarizeMarketSales(
      [
        { ...sale, special: true },
        { ...sale, parking: "unknown" },
        { ...sale, parking: "separate" },
        { ...sale, areaM2: 0.5 },
        { ...sale, price: NaN },
        { ...sale, date: "2026-02-30" },
      ],
      filter,
      updated,
    );
    expect(result.excludedCount).toBe(6);
    expect(result.sampleCount).toBe(0);
    expect(result.weightedMeanPerPing).toBeNull();
    expect(result.medianPerPing).toBeNull();
  });

  it("filters by county, district, building type and inclusive period", () => {
    const result = summarizeMarketSales(
      [
        { ...sale, date: filter.from },
        { ...sale, date: filter.to },
        { ...sale, county: "臺北市" },
        { ...sale, district: "南屯區" },
        { ...sale, buildingType: "公寓" },
        { ...sale, date: "2025-12-31" },
      ],
      filter,
      updated,
    );
    expect(result.sampleCount).toBe(2);
    expect(result.excludedCount).toBe(0);
  });

  it("rejects invalid scope and returns null for empty data", () => {
    expect(summarizeMarketSales([], filter, updated).medianPerPing).toBeNull();
    expect(() => summarizeMarketSales([], { ...filter, from: "2026-02-30" }, updated)).toThrow(
      RangeError,
    );
  });
});
