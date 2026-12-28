import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import snapshot from "@/data/market-pilot.json";
const PUBLIC_COLUMNS =
  readFileSync("src/lib/public-listings.ts", "utf8").match(
    /export const PUBLIC_COLUMNS\s*=\s*"([^"]+)"/,
  )?.[1] ?? "";

const source = (path: string) => readFileSync(path, "utf8");
it("keeps only district-level aggregates and no sale addresses", () => {
  expect(Object.keys(snapshot).sort()).toEqual(["updatedAt", "years"]);
  for (const item of snapshot.years) {
    expect(Object.keys(item).sort()).toEqual([
      "medianPerPing",
      "sampleCount",
      "weightedMeanPerPing",
      "year",
    ]);
    expect(item.sampleCount).toBeGreaterThanOrEqual(5);
  }
  expect(PUBLIC_COLUMNS).toContain("street_label");
  expect(
    PUBLIC_COLUMNS.split(",").filter((k) =>
      /address|latitude|longitude|^lat$|^lng$|^lon$|location|coordinates|geometry/i.test(k),
    ),
  ).toEqual([]);
});
it("keeps market sources attributed and local, without third-party geocoding", () => {
  const explorer = source("src/components/home/DistrictMap.tsx");
  const market = source("src/components/home/MarketPilot.tsx");
  expect(explorer).toContain("TOWN_MOI_1140318");
  expect(explorer).toContain("https://data.gov.tw/license");
  expect(market).toContain("https://data.gov.tw/dataset/18703");
  const importer = source("scripts/accept-market-official.py");
  expect(importer).toContain("https://plvr.land.moi.gov.tw/DownloadSeason?season=114S3");
  for (const code of [
    market,
    explorer,
    importer,
    source("scripts/import-market-pilot.py"),
    source("src/lib/public-listings.ts"),
  ]) {
    expect(code).not.toMatch(
      /navigator\.geolocation|exact_address|591\.com\.tw|leju\.com\.tw|taiwanhouse\.com\.tw/i,
    );
    for (const [, host] of code.matchAll(/https?:\/\/([\w.-]+)/g)) {
      expect([
        "github.com",
        "data.gov.tw",
        "lvr.land.moi.gov.tw",
        "plvr.land.moi.gov.tw",
      ]).toContain(host);
    }
  }
});
