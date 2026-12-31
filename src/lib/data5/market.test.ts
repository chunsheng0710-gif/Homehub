import { describe, expect, it } from "vitest";
import { marketScope, marketReport, comparableChange, reportAreas } from "./market";
import { handleData5 } from "./http.server";
import { applyIndexPolicy } from "./index-policy";

describe("data5 official aggregate adapter", () => {
  it("normalizes Taiwan names and rejects wrong district/city pairs", () => {
    expect(marketScope("臺中市", "西屯區")).toEqual({
      city: "台中市",
      district: "西屯區",
      type: 0,
    });
    expect(marketScope("台中市", "臺東市")).toBeNull();
    expect(marketScope("台中市", null, 5)).toBeNull();
  });
  it("uses verified snapshot and distinguishes partial and missing years", async () => {
    const s = marketScope("台中市", "西屯區", 1)!;
    const r = await marketReport(s);
    expect(r.years.find((y) => y.year === 2025)?.sampleCount).toBeGreaterThan(5);
    expect(r.years.at(-1)?.partialYear).toBe(true);
    expect(comparableChange(r, r, 2025, 2026)).toBeNull();
    expect(r.years.every((y) => y.distribution === null)).toBe(true);
    expect(
      (await marketReport(marketScope("嘉義市", "東區")!)).years.every(
        (y) => y.sampleCount === null,
      ),
    ).toBe(true);
    const areas = await reportAreas();
    expect(areas.filter((a) => a.district === null).length).toBe(22);
    expect(areas.some((a) => a.city === "嘉義市" && a.district === "東區")).toBe(false);
  });
  it("sitemap and report fail closed for unavailable or filtered pages", async () => {
    const base = "https://arelvoni.onrender.com";
    const sitemap = await handleData5(new Request(base + "/sitemap.xml"));
    expect(sitemap?.status).toBe(200);
    const xml = await sitemap!.text();
    expect(xml).toContain("/market-report/");
    expect(xml).not.toContain("/property/");
    expect(xml).not.toContain("/account");
    const page = await handleData5(
      new Request(
        base +
          "/market-report/" +
          encodeURIComponent("台中市") +
          "/" +
          encodeURIComponent("西屯區"),
      ),
    );
    expect(page?.status).toBe(200);
    expect(await page!.text()).toContain("每坪中位數");
    const empty = await handleData5(
      new Request(
        base + "/market-report/" + encodeURIComponent("嘉義市") + "/" + encodeURIComponent("東區"),
      ),
    );
    expect(empty?.status).toBe(404);
    expect(empty?.headers.get("X-Robots-Tag")).toContain("noindex");
    expect(
      (await handleData5(new Request(base + "/api/data5/market?city=台中市&city=台北市")))?.status,
    ).toBe(400);
    expect(
      applyIndexPolicy(new Request(base + "/buy?q=secret"), new Response("")).headers.get(
        "X-Robots-Tag",
      ),
    ).toContain("noindex");
  });
});
