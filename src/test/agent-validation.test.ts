import { describe, expect, it } from "vitest";
import { qualificationSchema, reviewSchema } from "@/lib/agent-validation";

const valid = {
  brokerage_name: "Example",
  branch_name: "Branch",
  brokerage_license_number: "L",
  credential_type: "agent",
  credential_number: "C",
  contact_email: "agent@example.test",
  contact_phone: "000",
};
describe("agent qualification", () => {
  it("accepts complete details", () =>
    expect(qualificationSchema.safeParse(valid).success).toBe(true));
  it("rejects injected role and status", () => {
    expect(qualificationSchema.safeParse({ ...valid, role: "admin" }).success).toBe(false);
    expect(qualificationSchema.safeParse({ ...valid, status: "approved" }).success).toBe(false);
  });
  it("rejects blank and invalid details", () => {
    expect(qualificationSchema.safeParse({ ...valid, brokerage_name: " " }).success).toBe(false);
    expect(qualificationSchema.safeParse({ ...valid, contact_email: "invalid" }).success).toBe(
      false,
    );
  });
  it("requires reasons for negative decisions", () => {
    const applicationId = "00000000-0000-4000-8000-000000000001";
    expect(reviewSchema.safeParse({ applicationId, status: "rejected", note: "" }).success).toBe(
      false,
    );
    expect(
      reviewSchema.safeParse({ applicationId, status: "needs_revision", note: " " }).success,
    ).toBe(false);
    expect(reviewSchema.safeParse({ applicationId, status: "approved", note: "" }).success).toBe(
      true,
    );
  });
});
