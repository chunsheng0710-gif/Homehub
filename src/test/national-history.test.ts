import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { it, expect } from "vitest";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import lock from "@/data/history-lock.json";

it("checks every published region, threshold, year, file digest and 22-city coverage", () => {
  expect(Object.values(lock.cities).sort()).toEqual([...ADMINISTRATIVE_CITIES].sort());
  const quarters = Array.from(
    { length: 56 },
    (_, i) => Math.floor((407 + i) / 4) + "S" + (((407 + i) % 4) + 1),
  );
  expect(Object.keys(lock.archives)).toEqual(quarters);
  const hashes: Record<string, string> = lock.files;
  const totals: Record<string, number[]> = lock.coverage;
  let count = 0,
    areas = 0;
  for (const [code, name] of Object.entries(lock.cities)) {
    const text = readFileSync("src/data/history/" + code + ".json", "utf8");
    expect(createHash("sha256").update(text).digest("hex")).toBe(hashes[name]);
    const data: Record<string, Record<string, Record<string, number[]>>> = JSON.parse(text);
    let samples = 0;
    for (const [district, kinds] of Object.entries(data)) {
      expect(district === "*" || districtsForCity(name).includes(district)).toBe(true);
      for (const [type, series] of Object.entries(kinds)) {
        expect(type).toMatch(/^[0-4]$/);
        for (const [year, values] of Object.entries(series)) {
          if (
            !/^(201[2-9]|202[0-6])$/.test(year) ||
            values.length !== 4 ||
            !values.every((x) => Number.isSafeInteger(x) && x > 0) ||
            values[0]! < 5
          )
            throw Error([code, district, type, year].join("/"));
          if (type === "0" && district === "*") samples += values[0]!;
          if (type !== "0" && values[0]! > (kinds["0"]?.[year]?.[0] ?? 0))
            throw Error("Subtype exceeds eligible population");
          if (district !== "*" && values[0]! > (data["*"]?.[type]?.[year]?.[0] ?? 0))
            throw Error("District exceeds city population");
        }
      }
    }
    expect(totals[name]).toEqual([Object.keys(data).length - 1, samples]);
    expect(samples).toBeGreaterThanOrEqual(5);
    if (["新竹市", "嘉義市"].includes(name)) expect(Object.keys(data)).toEqual(["*"]);
    count += samples;
    areas += Object.keys(data).length - 1;
  }
  expect([areas, count]).toEqual([324, 1470640]);
});
