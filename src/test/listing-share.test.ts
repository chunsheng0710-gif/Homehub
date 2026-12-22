import { describe, expect, it } from "vitest";
import { createListingShare } from "@/lib/listing-share";
import type { PublicListing } from "@/lib/public-listings";

const listing: PublicListing = {
  id: "12345678-1234-4234-8234-000000000001",
  title: "CI synthetic",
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
