import { describe, expect, it } from "vitest";
import { getAgent, getListing, searchListings } from "@/lib/listings";
import { toFilters, validateSearchParams } from "@/lib/search-params";

describe("sample listings", () => {
  it("has 12 listings, all marked as samples", async () => {
    const all = await searchListings();
    expect(all).toHaveLength(12);
    expect(all.every((l) => l.isSample)).toBe(true);
  });
});

describe("Phase 2.5A data integrity", () => {
  const original = [
    ["s-101", 28_800_000, 45.2, "xitun", "sale", "2026-11-28"],
    ["s-102", 18_800_000, 32.6, "nantun", "sale", "2026-11-20"],
    ["s-103", 32_500_000, 68, "beitun", "sale", "2026-11-12"],
    ["s-104", 9_680_000, 28.4, "taiping", "sale", "2026-12-02"],
    ["s-105", 22_300_000, 38.9, "west", "sale", "2026-11-05"],
    ["s-106", 12_500_000, 30.1, "north", "sale", "2026-10-30"],
    ["r-201", 32_000, 26.5, "xitun", "rent", "2026-12-04"],
    ["r-202", 15_500, 10.2, "nantun", "rent", "2026-11-25"],
    ["r-203", 25_000, 34, "beitun", "rent", "2026-11-18"],
    ["r-204", 18_000, 15.8, "west", "rent", "2026-11-09"],
    ["r-205", 16_800, 22, "north", "rent", "2026-11-01"],
    ["r-206", 28_000, 52, "taiping", "rent", "2026-10-26"],
  ] as const;

  it("preserves every original ID, price, area, district, transaction and publication date", async () => {
    for (const [id, price, areaPing, districtId, transactionType, listedAt] of original) {
      expect(await getListing(id)).toMatchObject({
        id,
        price,
        areaPing,
        districtId,
        transactionType,
        listedAt,
        isSample: true,
      });
    }
  });

  it("keeps unavailable area breakdowns, fees, registration and update dates null", async () => {
    for (const listing of await searchListings()) {
      expect(listing).toMatchObject({
        mainBuildingAreaPing: null,
        accessoryBuildingAreaPing: null,
        sharedAreaPing: null,
        landAreaPing: null,
        managementFeeTwd: null,
        managementFeeFrequency: null,
        buildingStructure: null,
        registeredUsage: null,
        communityName: null,
        updatedAt: null,
        parkingPriceIncluded: null,
      });
    }
  });

  it("never invents credentials, verified identities or public contacts for fictional agents", async () => {
    for (const listing of await searchListings()) {
      expect(getAgent(listing.agentId)).toMatchObject({
        isSample: true,
        credentialNumber: null,
        verificationStatus: "not_verified",
        photoUrl: null,
        publicPhone: null,
        publicEmail: null,
      });
    }
  });

  it("structures existing description facts without adding guessed quantities or fees", async () => {
    expect(await getListing("s-103")).toMatchObject({ parkingSpaces: 2, facilities: ["前院"] });
    expect(await getListing("s-101")).toMatchObject({
      facilities: ["健身房", "交誼廳"],
      parkingSpaces: null,
    });
    expect(await getListing("r-202")).toMatchObject({
      managementFeeIncludedInRent: true,
      managementFeeTwd: null,
    });
  });
});

describe("search compatibility", () => {
  it("retains six sale and six rental listings after clearing filters", async () => {
    expect(await searchListings({ transactionType: "sale" })).toHaveLength(6);
    expect(await searchListings({ transactionType: "rent" })).toHaveLength(6);
  });

  it("retains district matching through URL parameters for buy and rent", async () => {
    for (const [mode, id] of [
      ["sale", "s-101"],
      ["rent", "r-201"],
    ] as const) {
      const filters = toFilters(validateSearchParams({ district: "xitun" }), mode);
      expect((await searchListings(filters)).map((l) => l.id)).toEqual([id]);
    }
  });

  it("retains numeric price, area, bedroom, property type and keyword filters", async () => {
    expect(
      (
        await searchListings(
          toFilters(
            validateSearchParams({
              minPrice: "18000000",
              maxPrice: "23000000",
              minArea: "30",
              maxArea: "40",
              beds: "3",
              type: "elevator_building",
              q: "青桐",
            }),
            "sale",
          ),
        )
      ).map((l) => l.id),
    ).toEqual(["s-105"]);
    expect(
      (
        await searchListings(
          toFilters(
            validateSearchParams({
              minPrice: "20000",
              maxPrice: "30000",
              minArea: "30",
              maxArea: "40",
              beds: "3",
              type: "elevator_building",
            }),
            "rent",
          ),
        )
      ).map((l) => l.id),
    ).toEqual(["r-203"]);
  });

  it("keeps all four sale sorting orders based on original values", async () => {
    const expected = {
      latest: ["s-104", "s-101", "s-102", "s-103", "s-105", "s-106"],
      price_asc: ["s-104", "s-106", "s-102", "s-105", "s-101", "s-103"],
      price_desc: ["s-103", "s-101", "s-105", "s-102", "s-106", "s-104"],
      area_desc: ["s-103", "s-101", "s-105", "s-102", "s-106", "s-104"],
    } as const;
    for (const sort of ["latest", "price_asc", "price_desc", "area_desc"] as const) {
      expect((await searchListings({ transactionType: "sale", sort })).map((l) => l.id)).toEqual(
        expected[sort],
      );
    }
  });

  it("keeps all four rental sorting orders based on original values", async () => {
    const expected = {
      latest: ["r-201", "r-202", "r-203", "r-204", "r-205", "r-206"],
      price_asc: ["r-202", "r-205", "r-204", "r-203", "r-206", "r-201"],
      price_desc: ["r-201", "r-206", "r-203", "r-204", "r-205", "r-202"],
      area_desc: ["r-206", "r-203", "r-201", "r-205", "r-204", "r-202"],
    } as const;
    for (const sort of ["latest", "price_asc", "price_desc", "area_desc"] as const) {
      expect((await searchListings({ transactionType: "rent", sort })).map((l) => l.id)).toEqual(
        expected[sort],
      );
    }
  });
});

describe("listing detail lookup", () => {
  it("finds every sample by id and returns null for unknown ids", async () => {
    const { getListing } = await import("@/lib/listings");
    for (const l of await searchListings()) expect((await getListing(l.id))?.id).toBe(l.id);
    expect(await getListing("nope")).toBeNull();
  });
});
