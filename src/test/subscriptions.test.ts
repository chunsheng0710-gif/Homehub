import { describe, expect, it } from "vitest";
import {
  createSubscriptionInput,
  cancelSubscriptionInput,
  subscriptionKey,
  verifyPreview,
} from "@/lib/subscriptions";

const owner = "91000000-0000-4000-8000-000000000001";
const agent = "91000000-0000-4000-8000-000000000002";
const id = "91000000-0000-4000-8000-000000000003";
const input = {
  expectedOwner: owner,
  agentId: agent,
  priceId: id,
  starts: "2030-01-01T00:00:00Z",
  reason: "test",
};
const preview = {
  ownerId: owner,
  subscriptionId: id,
  status: "draft",
  priceTwd: 299,
  priceVersion: 1,
  durationDays: 30,
  startsAt: input.starts,
  endsAt: "2030-01-31T00:00:00Z",
  publishedCount: 12,
  draftQuota: 50,
  draftRemaining: 38,
  actualQuota: 15,
  actualRemaining: 3,
  grantsEntitlement: false,
};

describe("subscription draft security", () => {
  it("rejects client-supplied expiry, activation or quota", () => {
    expect(createSubscriptionInput.safeParse(input).success).toBe(true);
    for (const extra of [{ endsAt: input.starts }, { status: "active" }, { quota: 999 }]) {
      expect(createSubscriptionInput.safeParse({ ...input, ...extra }).success).toBe(false);
    }
  });

  it("requires cancellation reason and valid identity", () => {
    expect(
      cancelSubscriptionInput.safeParse({ expectedOwner: owner, subscriptionId: id, reason: " " })
        .success,
    ).toBe(false);
    expect(createSubscriptionInput.safeParse({ ...input, agentId: "other" }).success).toBe(false);
  });

  it("rejects forged owners, other subscriptions and actual entitlement", () => {
    expect(verifyPreview(preview, owner, id).actualRemaining).toBe(3);
    expect(() => verifyPreview(preview, agent, id)).toThrow();
    expect(() => verifyPreview(preview, owner, agent)).toThrow();
    expect(() => verifyPreview({ ...preview, grantsEntitlement: true }, owner, id)).toThrow();
  });

  it("isolates founder and member caches", () => {
    expect(subscriptionKey(owner, "founder")).not.toEqual(subscriptionKey(owner, "own"));
    expect(subscriptionKey(owner, "own")).not.toEqual(subscriptionKey(agent, "own"));
    expect(subscriptionKey(owner, "own")[0]).toBe("private");
  });
});
