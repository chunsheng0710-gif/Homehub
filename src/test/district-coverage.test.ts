import { describe, expect, it } from "vitest";
import { citySearchValues, normalizeCity } from "@/lib/location";
import { DISTRICTS } from "@/data/districts";
import { publicSearchPlan } from "@/lib/public-listings";

describe("Taichung districts", () => {
  it("contains all 29 unique districts", () => {
    expect(DISTRICTS).toHaveLength(29);
    expect(new Set(DISTRICTS.map((d) => d.id)).size).toBe(29);
    expect(new Set(DISTRICTS.map((d) => d.name)).size).toBe(29);
    expect(DISTRICTS.every((d) => d.cityId === "taichung")).toBe(true);
  });

  it("resolves every district ID for sale and rental searches", () => {
    for (const d of DISTRICTS) {
      for (const mode of ["sale", "rent"] as const) {
        const plan = publicSearchPlan({ district: d.id }, mode);
        expect(plan.city).toBe("台中市");
        expect(plan.district).toBe(d.name);
      }
    }
  });
});

describe("Taichung spelling compatibility", () => {
  it("normalizes both spellings without changing other cities", () => {
    expect(normalizeCity(" 臺中市 ")).toBe("台中市");
    expect(citySearchValues("台中市")).toEqual(["台中市", "臺中市"]);
    expect(citySearchValues("臺中市")).toEqual(["台中市", "臺中市"]);
    expect(citySearchValues("高雄市")).toEqual(["高雄市"]);
  });

  it("normalizes explicit city for every district and transaction", () => {
    for (const district of DISTRICTS) {
      for (const mode of ["sale", "rent"] as const) {
        expect(publicSearchPlan({ city: "臺中市", district: district.id }, mode)).toMatchObject({
          city: "台中市",
          district: district.name,
        });
      }
    }
  });
});
