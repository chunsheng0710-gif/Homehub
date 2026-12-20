import { describe, expect, it } from "vitest";
import { supportCreate, supportResolve } from "@/lib/support";

const expectedOwner = "56000000-0000-4000-8000-000000000001";
const ticketId = "56000000-0000-4000-8000-000000000002";
describe("isolated support candidate", () => {
  it("accepts only explicit categories, owner and bounded messages", () => {
    const value = {
      expectedOwner,
      category: "report",
      listingId: ticketId,
      message: "Test report details",
    };
    expect(supportCreate.safeParse(value).success).toBe(true);
    expect(supportCreate.safeParse({ ...value, category: "privacy" }).success).toBe(false);
    expect(supportCreate.safeParse({ ...value, message: "x" }).success).toBe(false);
    expect(supportCreate.safeParse({ ...value, user_id: ticketId }).success).toBe(false);
    expect(supportCreate.safeParse({ ...value, expectedOwner: "bad" }).success).toBe(false);
  });
  it("rejects backwards transitions", () => {
    const value = { expectedOwner, ticketId, from: "open", to: "in_review", response: "Review" };
    expect(supportResolve.safeParse(value).success).toBe(true);
    expect(supportResolve.safeParse({ ...value, from: "in_review" }).success).toBe(false);
    expect(supportResolve.safeParse({ ...value, to: "resolved", from: "in_review" }).success).toBe(
      true,
    );
    expect(supportResolve.safeParse({ ...value, response: "" }).success).toBe(false);
  });
});
