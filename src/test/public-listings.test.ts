import { describe, expect, it } from "vitest";
import { publicSearchPlan, PUBLIC_COLUMNS } from "@/lib/public-listings";

describe("public search plan", () => {
  it("paginates twenty results with deterministic sort", () => {
    expect(publicSearchPlan({ page: 3, sort: "price_asc" }, "sale")).toMatchObject({
      from: 40,
      to: 59,
      column: "price_twd",
      ascending: true,
    });
  });
  it("maps legacy Taichung district links", () => {
    expect(publicSearchPlan({ district: "xitun" }, "rent")).toMatchObject({
      city: "台中市",
      district: "西屯區",
      mode: "rent",
    });
  });
  it("keeps explicit city and numeric filters", () => {
    expect(
      publicSearchPlan(
        { city: "高雄市", district: "左營區", minPrice: 10000, maxArea: 30, beds: 2 },
        "rent",
      ),
    ).toMatchObject({
      city: "高雄市",
      district: "左營區",
      minPrice: 10000,
      maxArea: 30,
      beds: 2,
    });
  });
  it("bounds invalid page and excludes private fields", () => {
    expect(publicSearchPlan({ page: -1 }, "sale").from).toBe(0);
    expect(PUBLIC_COLUMNS.split(",")).not.toContain("agent_id");
    expect(PUBLIC_COLUMNS.split(",")).not.toContain("exact_address");
  });
});
