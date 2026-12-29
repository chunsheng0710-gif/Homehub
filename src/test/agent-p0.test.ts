import { it, expect } from "vitest";
import { priceInput, listingPriceTwd } from "@/lib/listing-price";
import { qualificationSchema, registryReview } from "@/lib/agent-validation";
it("round trips existing prices and keeps rent in dollars", () => {
  for (const v of [1, 10000, 12340000, 12345678, 100000000000])
    for (const t of ["sale", "rent"] as const) expect(listingPriceTwd(priceInput(v, t), t)).toBe(v);
  expect(listingPriceTwd("1280.5", "sale")).toBe(12805000);
  expect(listingPriceTwd("0.0001", "sale")).toBe(1);
  for (const v of ["1.12345", "1e5", "-1", "0", "10000001"])
    expect(listingPriceTwd(v, "sale")).toBeNaN();
  expect(listingPriceTwd("12000.2", "rent")).toBeNaN();
});
it("separates company IDs and permits without coercing a leading zero", () => {
  const data = {
    brokerage_name: "test",
    branch_name: "test",
    brokerage_license_number: "",
    company_tax_id: "01234567",
    credential_type: "agent",
    credential_number: "test",
    contact_phone: "000",
    contact_email: "test@example.test",
  };
  expect(qualificationSchema.parse(data).company_tax_id).toBe("01234567");
  expect(
    qualificationSchema.safeParse({ ...data, brokerage_license_number: "permit" }).success,
  ).toBe(false);
  for (const id of ["", "123", "1234567a"])
    expect(qualificationSchema.safeParse({ ...data, company_tax_id: id }).success).toBe(false);
  expect(
    qualificationSchema.safeParse({
      ...data,
      company_tax_id: "",
      brokerage_license_number: "01234567",
    }).success,
  ).toBe(false);
  expect(
    qualificationSchema.safeParse({
      ...data,
      company_tax_id: "",
      brokerage_license_number: "permit",
    }).success,
  ).toBe(true);
});
it("requires all four checks and evidence to approve", () => {
  const full = {
    applicationId: "86000000-0000-4000-8000-000000000001",
    version: new Date().toISOString(),
    status: "approved",
    note: "",
    business: true,
    permit: true,
    employment: true,
    credential: true,
    evidence: "isolated",
    license: "test",
    until: "2099-01-01",
  };
  expect(registryReview.safeParse(full).success).toBe(true);
  for (const key of ["business", "permit", "credential", "employment"])
    expect(registryReview.safeParse({ ...full, [key]: false }).success).toBe(false);
});
