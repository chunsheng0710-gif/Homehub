import { describe, expect, it } from "vitest";
import {
  adminChange,
  founderKey,
  founderOperationsResults,
  founderOverview,
  listingModerationChange,
  memberStatusChange,
  requireFounderSession,
} from "@/lib/founder";

const a = "80000000-0000-4000-8000-000000000001";
const b = "80000000-0000-4000-8000-000000000002";
const input = { expectedOwner: a, targetId: b, grant: true, reason: "synthetic test" };

describe("founder security", () => {
  it("rejects another session and ordinary admin authority", () => {
    expect(() => requireFounderSession(a, b, true)).toThrow();
    expect(() => requireFounderSession(a, a, false)).toThrow();
    expect(() => requireFounderSession(a, a, true)).not.toThrow();
  });

  it("rejects self changes and empty reasons", () => {
    expect(adminChange.safeParse({ ...input, targetId: a }).success).toBe(false);
    expect(adminChange.safeParse({ ...input, reason: " " }).success).toBe(false);
    expect(adminChange.safeParse(input).success).toBe(true);
  });

  it("rejects self suspension, unchanged status and missing reasons", () => {
    const change = {
      expectedOwner: a,
      targetId: b,
      from: "active",
      to: "suspended",
      reason: "test",
    };
    expect(memberStatusChange.safeParse(change).success).toBe(true);
    expect(memberStatusChange.safeParse({ ...change, targetId: a }).success).toBe(false);
    expect(memberStatusChange.safeParse({ ...change, to: "active" }).success).toBe(false);
    expect(memberStatusChange.safeParse({ ...change, reason: " " }).success).toBe(false);
  });

  it("rejects extra identity fields", () => {
    expect(adminChange.safeParse({ ...input, actorId: b }).success).toBe(false);
  });

  it("isolates founder caches by account", () => {
    expect(founderKey(a)).not.toEqual(founderKey(b));
    expect(founderKey(a)[0]).toBe("private");
  });

  it("rejects private fields in founder operations results", () => {
    const agent = {
      id: b,
      display_name: "CI agent",
      status: "active",
      qualification: "approved",
      brokerage_name: null,
      founding_slot: null,
      ends_at: null,
    };
    const result = { ownerId: a, agents: [agent], listings: [] };
    expect(founderOperationsResults.safeParse(result).success).toBe(true);
    const leaked = { ...result, agents: [{ ...agent, contact_email: "private@example.test" }] };
    expect(founderOperationsResults.safeParse(leaked).success).toBe(false);
  });

  it("requires a valid listing and a moderation reason", () => {
    const request = { expectedOwner: a, listingId: b, block: true, reason: "test" };
    expect(listingModerationChange.safeParse(request).success).toBe(true);
    expect(listingModerationChange.safeParse({ ...request, reason: " " }).success).toBe(false);
    const invalid = listingModerationChange.safeParse({ ...request, listingId: "invalid" });
    expect(invalid.success).toBe(false);
    expect(listingModerationChange.safeParse({ ...request, actorId: b }).success).toBe(false);
  });

  it("rejects malformed overview data", () => {
    expect(founderOverview.safeParse({ ownerId: a, members: -1 }).success).toBe(false);
  });
});
