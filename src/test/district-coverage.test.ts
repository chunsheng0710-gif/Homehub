import { describe, expect, it } from "vitest";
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
