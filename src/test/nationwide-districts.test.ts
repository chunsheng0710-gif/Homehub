import { describe, expect, it } from "vitest";
import {
  ADMINISTRATIVE_AREAS,
  ADMINISTRATIVE_CITIES,
  districtsForCity,
  isRegisteredArea,
} from "@/data/administrative-areas";

describe("candidate administrative area registry", () => {
  it("has 22 cities and 368 unique registered pairs", () => {
    expect(ADMINISTRATIVE_CITIES).toHaveLength(22);
    const pairs = Object.entries(ADMINISTRATIVE_AREAS).flatMap(([city, districts]) =>
      districts.map((district) => city + district),
    );
    expect(pairs).toHaveLength(368);
    expect(new Set(pairs).size).toBe(368);
    for (const [city, districts] of Object.entries(ADMINISTRATIVE_AREAS)) {
      for (const district of districts) {
        expect(isRegisteredArea(city, district)).toBe(true);
      }
    }
  });

  it("rejects mismatched cities and supports legacy spelling and islands", () => {
    expect(isRegisteredArea("高雄市", "西屯區")).toBe(false);
    expect(isRegisteredArea("臺中市", "西屯區")).toBe(true);
    expect(isRegisteredArea("台東縣", "台東市")).toBe(true);
    expect(isRegisteredArea("金門縣", "烏坵鄉")).toBe(true);
    expect(isRegisteredArea("連江縣", "東引鄉")).toBe(true);
    expect(districtsForCity("constructor")).toEqual([]);
  });
});
