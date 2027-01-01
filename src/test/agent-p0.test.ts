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
    qualificationSchema.safeParse({ ...data, brokerage_license_number: "合成地字第1234506789號" })
      .success,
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
      brokerage_license_number: "合成地字第1234506789號",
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
    license: "合成地字第1234506789號",
    until: "2099-01-01",
  };
  expect(registryReview.safeParse(full).success).toBe(true);
  for (const key of ["business", "permit", "credential", "employment"])
    expect(registryReview.safeParse({ ...full, [key]: false }).success).toBe(false);
});
import { validPermit } from "@/lib/agency-permit";
import { isTransientRead } from "@/lib/private-cache";
it("accepts a complete long reference only in the permit format", () => {
  expect(validPermit("合成地字第1234506789號")).toBe(true);
  for (const x of [
    "01234567",
    "0912345678",
    "電話0912345678",
    "測試字第0912345678號",
    "合成地字第1234506789",
    "合成地字第1234506789號 @",
  ])
    expect(validPermit(x)).toBe(false);
});
it("never treats a rejected identity check as a network outage", () => {
  expect(isTransientRead(new TypeError("Load failed"))).toBe(true);
  expect(isTransientRead(new TypeError("Failed to fetch"))).toBe(true);
  expect(isTransientRead(new Error("登入身分已變更"))).toBe(false);
});
