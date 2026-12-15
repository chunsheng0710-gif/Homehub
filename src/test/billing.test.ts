import { describe, expect, it } from "vitest";
import { appendPriceInput, archivePlanInput, billingKey, createPlanInput } from "@/lib/billing";

const owner = "90000000-0000-4000-8000-000000000001";
const plan = "90000000-0000-4000-8000-000000000002";
const input = {
  expectedOwner: owner,
  planId: plan,
  price: 299,
  quota: 15,
  days: 30,
  effective: "2030-01-01T00:00:00Z",
  reason: "synthetic",
};

describe("billing draft input security", () => {
  it("rejects attempts to activate a plan or forge an actor", () => {
    const draft = { expectedOwner: owner, code: "personal", name: "個人", reason: "test" };
    expect(createPlanInput.safeParse(draft).success).toBe(true);
    expect(createPlanInput.safeParse({ ...draft, status: "active" }).success).toBe(false);
    expect(createPlanInput.safeParse({ ...draft, actorId: plan }).success).toBe(false);
  });

  it("rejects out-of-range prices, quotas and terms", () => {
    expect(appendPriceInput.safeParse(input).success).toBe(true);
    for (const patch of [{ price: -1 }, { price: 0.5 }, { quota: 0 }, { days: 367 }]) {
      expect(appendPriceInput.safeParse({ ...input, ...patch }).success).toBe(false);
    }
  });

  it("requires UTC date syntax and audit reasons", () => {
    expect(appendPriceInput.safeParse({ ...input, effective: "tomorrow" }).success).toBe(false);
    expect(appendPriceInput.safeParse({ ...input, reason: " " }).success).toBe(false);
    expect(archivePlanInput.safeParse({ expectedOwner: owner, planId: plan }).success).toBe(false);
  });

  it("isolates billing cache by account", () => {
    expect(billingKey(owner)).not.toEqual(billingKey(plan));
    expect(billingKey(owner)[0]).toBe("private");
  });
});
