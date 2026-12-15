import { describe, expect, it } from "vitest";
import {
  formatArea,
  formatLayout,
  formatPrice,
  formatOptionalArea,
  formatManagementFee,
  formatListingDate,
} from "@/lib/format";

describe("Taiwan formatting", () => {
  it("formats sale prices in 萬", () => expect(formatPrice(18_800_000, "sale")).toBe("1,880萬"));
  it("formats rent per month", () => expect(formatPrice(25_000, "rent")).toBe("NT$25,000/月"));
  it("formats area in 坪", () => expect(formatArea(34.5)).toBe("34.5 坪"));
  it("formats layout", () => expect(formatLayout(3, 2, 2)).toBe("3房2廳2衛"));
});

describe("optional property information", () => {
  it("distinguishes missing area from a known zero area", () => {
    expect(formatOptionalArea(null)).toBe("未提供");
    expect(formatOptionalArea()).toBe("未提供");
    expect(formatOptionalArea(0)).toBe("0 坪");
    expect(formatOptionalArea(25.5)).toBe("25.5 坪");
  });
  it("formats numeric management fees with their billing frequency", () => {
    expect(formatManagementFee(2500, "monthly")).toBe("NT$2,500/月");
    expect(formatManagementFee(7500, "quarterly")).toBe("NT$7,500/季");
    expect(formatManagementFee(30000, "yearly")).toBe("NT$30,000/年");
    expect(formatManagementFee(80, "per_ping_monthly")).toBe("NT$80/坪/月");
    expect(formatManagementFee(null, "monthly")).toBe("未提供");
    expect(formatManagementFee(0, "monthly")).toBe("NT$0/月");
    expect(formatManagementFee(2500)).toBe("NT$2,500（計費週期未提供）");
  });
  it("shows publication dates without timezone shifts and does not invent update dates", () => {
    expect(formatListingDate("2026-11-28")).toBe("2026/11/28");
    expect(formatListingDate(null)).toBe("未提供");
    expect(formatListingDate("2026-02-30")).toBe("未提供");
    expect(formatListingDate("invalid")).toBe("未提供");
  });
});
