import { describe, expect, it } from "vitest";
import { saveDraftInput } from "@/lib/listing-draft";

const valid = {
  listingId: null,
  expectedOwner: "40000000-0000-4000-8000-000000000001",
  exactAddress: "Example road 12號",
  fields: {
    title: "Synthetic",
    transaction_type: "sale",
    property_type: "apartment",
    city: "台中市",
    district: "西區",
    street_label: "Example road",
    price_twd: 1000000,
    area_ping: 20,
    bedrooms: 2,
    living_rooms: 1,
    bathrooms: 1,
    floor: 2,
    total_floors: 5,
    building_age_years: null,
    has_parking: false,
    description: "",
  },
};

describe("listing draft validation", () => {
  it("accepts sale and rental drafts", () => {
    expect(saveDraftInput.safeParse(valid).success).toBe(true);
    expect(
      saveDraftInput.safeParse({
        ...valid,
        fields: { ...valid.fields, transaction_type: "rent", price_twd: 20000 },
      }).success,
    ).toBe(true);
  });
  it("rejects a district from a different city", () => {
    expect(
      saveDraftInput.safeParse({ ...valid, fields: { ...valid.fields, district: "左營區" } })
        .success,
    ).toBe(false);
  });
  it("rejects invalid prices and area", () => {
    for (const fields of [{ price_twd: -1 }, { price_twd: 1.5 }, { area_ping: 0 }]) {
      expect(
        saveDraftInput.safeParse({ ...valid, fields: { ...valid.fields, ...fields } }).success,
      ).toBe(false);
    }
  });
  it("rejects invalid floors", () => {
    expect(
      saveDraftInput.safeParse({ ...valid, fields: { ...valid.fields, floor: 6 } }).success,
    ).toBe(false);
  });
  it("rejects protected field injection", () => {
    for (const fields of [{ status: "published" }, { agent_id: "other" }]) {
      expect(
        saveDraftInput.safeParse({ ...valid, fields: { ...valid.fields, ...fields } }).success,
      ).toBe(false);
    }
  });
  it("rejects missing address or public door number", () => {
    expect(saveDraftInput.safeParse({ ...valid, exactAddress: "" }).success).toBe(false);
    expect(
      saveDraftInput.safeParse({
        ...valid,
        fields: { ...valid.fields, street_label: "Example 12號" },
      }).success,
    ).toBe(false);
  });
});

describe("public address privacy", () => {
  it("rejects copied private addresses across public fields", () => {
    for (const key of ["title", "city", "district", "description", "street_label"]) {
      expect(
        saveDraftInput.safeParse({
          ...valid,
          fields: { ...valid.fields, [key]: "EXAMPLE ROAD １２ 號" },
        }).success,
      ).toBe(false);
    }
  });
  it("rejects partial door numbers in public descriptions", () => {
    expect(
      saveDraftInput.safeParse({
        ...valid,
        fields: { ...valid.fields, description: "門牌 １２－３號" },
      }).success,
    ).toBe(false);
  });
});

it.each([
  "591.com.tw",
  "rakuya.com.tw",
  "housefun.com.tw",
  "sinyi.com.tw",
  "yungching.com.tw",
  "ＨＯＵＳＥＦＵＮ．ＣＯＭ．ＴＷ",
  "si\u200bnYi.com.tw",
  "25.01234,121.51234",
])("blocks external source or precise location %s across public fields", (value) => {
  for (const field of ["title", "street_label", "description"]) {
    expect(
      saveDraftInput.safeParse({ ...valid, fields: { ...valid.fields, [field]: value } }).success,
    ).toBe(false);
  }
});
