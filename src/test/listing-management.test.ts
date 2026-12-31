import { safeListingCopy } from "@/lib/listing-draft";
import { describe, expect, it } from "vitest";
import {
  dashboardInput,
  listingAllowance,
  publicationInput,
  requireApprovedAgent,
} from "@/lib/listing-management";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";

const benefit = {
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2026-04-01T00:00:00Z",
  max_concurrent_listings: 15,
};
const now = Date.parse("2026-03-30T00:00:00Z");
describe("listing dashboard", () => {
  it("calculates quota and upcoming expiry", () => {
    expect(listingAllowance(benefit, 14, now)).toEqual({
      active: true,
      limit: 15,
      remaining: 1,
      daysRemaining: 2,
    });
  });
  it("never grants expired, future or missing entitlements", () => {
    expect(listingAllowance(benefit, 0, Date.parse(benefit.ends_at)).remaining).toBe(0);
    expect(listingAllowance(benefit, 0, Date.parse(benefit.starts_at) - 1).active).toBe(false);
    expect(listingAllowance(null, 0, now).limit).toBe(0);
  });
  it("clamps exhausted quota", () => {
    expect(listingAllowance(benefit, 16, now).remaining).toBe(0);
  });
  it("requires approved agent status and role", () => {
    expect(() => requireApprovedAgent(false, "approved")).toThrow();
    expect(() => requireApprovedAgent(true, "pending")).toThrow();
    expect(() => requireApprovedAgent(true, "approved")).not.toThrow();
  });
  it("rejects foreign owner input and invalid pagination", () => {
    expect(dashboardInput.safeParse({ status: "all", page: 0, agent_id: "other" }).success).toBe(
      false,
    );
    expect(dashboardInput.safeParse({ status: "all", page: -1 }).success).toBe(false);
  });
  it("rejects malformed publication requests", () => {
    expect(publicationInput.safeParse({ listingId: "invalid", publish: true }).success).toBe(false);
  });
  it("isolates dashboard cache and checks response identity", () => {
    expect(privateQueryKey("listing-dashboard", "a")).not.toEqual(
      privateQueryKey("listing-dashboard", "b"),
    );
    expect(() => assertSessionOwner("a", "b")).toThrow();
  });
});

it("requires a versioned rights declaration only for publication", () => {
  const id = "93000000-0000-4000-8000-000000000005";
  const base = { listingId: id, expectedOwner: id };
  expect(publicationInput.safeParse({ ...base, publish: false }).success).toBe(true);
  const publish = { ...base, publish: true, version: "2026-12-28T00:00:00Z" };
  expect(publicationInput.safeParse(publish).success).toBe(false);
  expect(publicationInput.safeParse({ ...publish, rights: "mandate-signed-ad-v2" }).success).toBe(
    true,
  );
  for (const value of [
    "５９１．ｃｏｍ．ｔｗ",
    "https://example.org",
    "24.12345,120.65432",
    "120.65432 24.12345",
    "leju.com.tw",
  ])
    expect(safeListingCopy(value)).toBe(false);
  expect(safeListingCopy("西屯區，月租 25910 元")).toBe(true);
});
