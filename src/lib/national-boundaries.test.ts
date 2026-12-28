import { expect, it } from "vitest";
import sources from "@/data/boundary-sources.json";
import taichung from "@/data/taichung-boundaries.json";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
const files = import.meta.glob<{ default: typeof taichung }>("../data/area-shapes/*.json");
it("covers 368 districts exactly once by city with bounded local paths", async () => {
  expect(Object.keys(sources.cities).sort()).toEqual([...ADMINISTRATIVE_CITIES].sort());
  expect(Object.keys(files)).toHaveLength(21);
  let count = 0;
  for (const [city, source] of Object.entries(sources.cities)) {
    const list =
      city === "台中市"
        ? taichung
        : (await files["../data/area-shapes/" + source.code + ".json"]!()).default;
    expect(list.map((v) => v.name).sort()).toEqual([...districtsForCity(city)].sort());
    for (const shape of list) {
      expect(Object.keys(shape).sort()).toEqual(["d", "name", "x", "y"]);
      expect(shape.d).toMatch(/^M\d+,-?\d+( \d+,-?\d+){2,}Z$/);
      expect(shape.x >= 0 && shape.x <= 1000 && shape.y >= -76 && shape.y <= 564).toBe(true);
      count++;
    }
  }
  expect(count).toBe(368);
});
