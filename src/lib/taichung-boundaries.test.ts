import { createHash } from "node:crypto";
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

it("pins simplified TOWN_MOI_1140318 via pdmaptw c2c91b30 and excludes point records", () => {
  expect(createHash("sha256").update(JSON.stringify(shapes)).digest("hex")).toBe(
    "b25aeecd0c4a3c0cd697be676f56ccbf52cf6725f5175fa7c13a515ec3931a4d",
  );
  for (const shape of shapes) expect(Object.keys(shape).sort()).toEqual(["d", "name", "x", "y"]);
});
