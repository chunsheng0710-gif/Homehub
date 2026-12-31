import { expect, it } from "vitest";
import {
  blankExtras,
  composeDetails,
  mapSearch,
  publicOrigin,
  routeLink,
  splitDetails,
  validExtras,
  type Extras,
} from "@/lib/listing-area";
import { listingRef, listingIdFromRef } from "@/lib/listing-reference";
const extras: Extras = {
  stops: [{ kind: "火車站", name: "測試站", walk: "650", drive: "" }],
  aspect: "西北",
  fee: "0",
  tags: ["電梯", "陽台"],
};
it("round-trips public notes and distinguishes unknown distances from zero fees", () => {
  const text = "附錄\n屋況說明";
  expect(splitDetails(composeDetails(text, extras))).toEqual({ text, extras });
  expect(splitDetails(composeDetails("", extras))).toEqual({ text: "", extras });
  for (const legacy of ["普通介紹", "說明\n【物件補充｜刊登者提供】\n車位：無", "標點｜\n下一行"]) {
    expect(splitDetails(legacy)).toEqual({ text: legacy, extras: blankExtras() });
  }
});
it("limits stops, forbids door numbers, phone numbers and fabricated route defaults", () => {
  for (const name of ["文心路3號", "測試0922222222", "https://bad", "24.123,121.22", "測試路３號"])
    expect(routeLink("台中市", name, "driving")).toBeUndefined();
  for (const walk of ["0", "-1", "1.2", "1000000"])
    expect(validExtras({ ...extras, stops: [{ ...extras.stops[0]!, walk }] })).toBe(false);
  expect(validExtras({ ...extras, stops: Array(9).fill(extras.stops[0]) })).toBe(false);
});
it("only uses an approved district and a coarse public road for route links", () => {
  expect(publicOrigin("台中市", "左營區", "路")).toBe("");
  for (const street of [
    "文心路123號",
    "文心路18巷",
    "文心路三樓",
    "123.4567",
    "文心路&origin=私宅",
  ])
    expect(publicOrigin("台中市", "西屯區", street)).toBe("台灣台中市西屯區");
  const origin = publicOrigin("台中市", "西屯區", "臺灣大道三段");
  expect(origin).toBe("台灣台中市西屯區臺灣大道三段");
  expect(new URL(mapSearch(origin, "學校")).searchParams.get("query")).toContain("附近的學校");
  for (const mode of ["walking", "driving"] as const) {
    const url = new URL(routeLink(origin, "臺中車站", mode)!);
    expect(url.origin).toBe("https://www.google.com");
    expect(url.searchParams.get("origin")).toBe(origin);
    expect(url.searchParams.get("travelmode")).toBe(mode);
  }
});
it("search references map back to exactly one UUID, even with shared prefixes", () => {
  for (const id of [
    "00000000-0000-0000-0000-000000000001",
    "00000000-0000-0000-0000-000000000002",
    "ffffffff-ffff-ffff-ffff-ffffffffffff",
  ])
    expect(listingIdFromRef(listingRef(id).toLowerCase())).toBe(id);
  expect(listingIdFromRef("AV-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ")).toBeNull();
  expect(listingIdFromRef("市中心")).toBeNull();
});
import { mapFrame } from "@/lib/embed-map";
it("keeps the Embed API off without a key and limits the request to the coarse public scope", () => {
  const area = publicOrigin("台中市", "西屯區", "臺中市西屯區文心路");
  expect(area).toBe("台灣台中市西屯區文心路");
  expect(mapFrame("", area, false, "")).toBe("");
  const testKey = "AIza" + "x".repeat(35);
  const link = new URL(mapFrame(testKey, area, true, "高鐵站"));
  expect(link.origin + link.pathname).toBe("https://www.google.com/maps/embed/v1/search");
  expect(link.searchParams.get("q")).toBe(area + " 附近的高鐵站");
  expect(link.searchParams.get("maptype")).toBe("satellite");
  expect(new URL(mapFrame(testKey, area, false, "")).pathname).toBe("/maps/embed/v1/place");
});
