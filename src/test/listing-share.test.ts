import { describe, expect, it } from "vitest";
import { createListingShare } from "@/lib/listing-share";
import type { PublicListing } from "@/lib/public-listings";

const listing: PublicListing = {
  id: "12345678-1234-4234-8234-000000000001",
  title: "CI synthetic",
  ad_credit: {
    agency: "合成經紀業",
    branch: "合成分店",
    permit: "許可字第456號",
    broker: "測試經紀人",
    cert: "簽章字第789號",
    staff: "測試員",
    kind: "不動產經紀營業員",
    number: "測試字第123號",
    franchise: true,
  },
  transaction_type: "sale",
  property_type: "apartment",
  city: "台中市",
  district: "西屯區",
  street_label: "Example road",
  price_twd: 10000000,
  area_ping: 30,
  bedrooms: 2,
  living_rooms: 1,
  bathrooms: 1,
  floor: null,
  total_floors: null,
  building_age_years: null,
  has_parking: false,
  description: "Do not copy description",
  published_at: null,
  updated_at: "2026-01-01T00:00:00Z",
};

describe("public listing share", () => {
  it("copies only approved summary fields and a canonical public URL", () => {
    const result = createListingShare(listing);
    expect(result.url).toBe("https://arelvoni.onrender.com/property/" + listing.id);
    expect(result.text).toContain("台中市西屯區");
    expect(result.text).toContain("1,000萬");
    expect(result.text).not.toContain(listing.description);
    expect(result.text).not.toContain(listing.street_label);
  });

  it("rejects a non-UUID or a URL injection", () => {
    expect(() => createListingShare({ ...listing, id: "//evil.example" })).toThrow();
  });

  it("labels monthly rent correctly", () => {
    expect(
      createListingShare({ ...listing, transaction_type: "rent", price_twd: 25000 }).text,
    ).toContain("NT$25,000/月");
  });
});
it("blocks incomplete ads and rejects contact or internal fields", () => {
  for (const ad_credit of [
    undefined,
    null,
    {},
    { ...(listing.ad_credit as object), staff: "0912345678" },
    { ...(listing.ad_credit as object), kind: "房仲" },
    { ...(listing.ad_credit as object), evidence: "private" },
  ])
    expect(() => createListingShare({ ...listing, ad_credit })).toThrow();
  expect(createListingShare(listing).text).toContain("不動產經紀營業員證明");
  const broker = createListingShare({
    ...listing,
    ad_credit: {
      ...(listing.ad_credit as object),
      kind: "不動產經紀人",
      broker: "測試員",
      cert: "測試字第123號",
      franchise: false,
    },
  }).text;
  expect(broker).toContain("非加盟經營");
  expect(broker).toContain("不動產經紀人證書");
});
it("requires the permit and separate signatory and excludes private references", () => {
  const credit = listing.ad_credit as Record<string, unknown>;
  for (const key of ["branch", "permit", "cert", "broker"])
    expect(() =>
      createListingShare({ ...listing, ad_credit: { ...credit, [key]: null } }),
    ).toThrow();
  for (const field of [
    { cert: credit["number"] },
    { mandate: "PRIVATE" },
    { signature: "PRIVATE" },
  ])
    expect(() => createListingShare({ ...listing, ad_credit: { ...credit, ...field } })).toThrow();
  const text = createListingShare(listing).text;
  for (const value of ["簽章經紀人", "刊登營業員", "簽章字第789號", "許可字第456號", "非政府認證"])
    expect(text).toContain(value);
});
import { adLines } from "@/lib/ad-credit";
it("retains the full brokerage reference without relaxing staff credential limits", () => {
  const permit = "合成地字第1234506789號";
  const credit = { ...listing.ad_credit!, permit };
  expect(adLines(credit)?.join(" ")).toContain(permit);
  for (const field of ["cert", "number", "agency", "branch"])
    expect(adLines({ ...credit, [field]: permit })).toBeNull();
});
