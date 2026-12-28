import { expect, it } from "vitest";
import shapes from "@/data/taichung-boundaries.json";
import { DISTRICTS } from "@/data/districts";
it("covers precisely the 29 Taichung districts with closed local paths", () => {
  expect(shapes).toHaveLength(29);
  expect(shapes.map((s) => s.name).sort()).toEqual(DISTRICTS.map((d) => d.name).sort());
  for (const s of shapes) {
    expect(s.d).toMatch(/^M\d+,\d+( \d+,\d+){2,}Z$/);
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.y).toBeLessThanOrEqual(488);
  }
});
