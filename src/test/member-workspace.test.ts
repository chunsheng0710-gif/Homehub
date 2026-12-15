import { describe, expect, it } from "vitest";
import {
  favoriteInput,
  joinVisibleReferences,
  savedFilters,
  saveSearchInput,
  workspaceQueryKey,
} from "@/lib/member-workspace";

const owner = "70000000-0000-4000-8000-000000000001";
const listing = "71000000-0000-4000-8000-000000000001";

describe("member workspace", () => {
  it("rejects forged owner fields and malformed identifiers", () => {
    expect(
      favoriteInput.safeParse({ expectedOwner: owner, listingId: listing, save: true }).success,
    ).toBe(true);
    expect(
      favoriteInput.safeParse({ expectedOwner: owner, listingId: "bad", save: true }).success,
    ).toBe(false);
    expect(
      favoriteInput.safeParse({
        expectedOwner: owner,
        listingId: listing,
        save: true,
        user_id: owner,
      }).success,
    ).toBe(false);
  });
  it("rejects unknown filters and reversed ranges", () => {
    expect(savedFilters.safeParse({ page: 2 }).success).toBe(false);
    expect(savedFilters.safeParse({ minPrice: 200, maxPrice: 100 }).success).toBe(false);
    expect(savedFilters.safeParse({ beds: 1.5 }).success).toBe(false);
  });
  it("accepts valid saved search with normalized label", () => {
    expect(
      saveSearchInput.parse({
        expectedOwner: owner,
        label: " 找房 ",
        mode: "rent",
        filters: { city: "台中市" },
      }).label,
    ).toBe("找房");
  });
  it("isolates query keys by member", () => {
    expect(workspaceQueryKey(owner)).not.toEqual(workspaceQueryKey(listing));
  });
  it("keeps hidden references without a listing snapshot", () => {
    expect(joinVisibleReferences([{ listing_id: listing }], [])).toEqual([
      { reference: { listing_id: listing }, listing: null },
    ]);
  });
});
