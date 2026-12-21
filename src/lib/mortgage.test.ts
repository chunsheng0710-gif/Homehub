import { describe, expect, it } from "vitest";
import { calculateMortgage, type MortgageInput } from "./mortgage";

const base: MortgageInput = {
  price: 10000000,
  downPayment: 2000000,
  annualRate: 2.5,
  years: 30,
  graceMonths: 0,
  method: "annuity",
};

describe("mortgage calculation", () => {
  it("calculates fixed payments and repays principal", () => {
    const result = calculateMortgage(base);
    expect(result.loan).toBe(8000000);
    expect(result.firstPayment).toBeCloseTo(31609.67, 1);
    expect(result.lastPayment).toBeCloseTo(result.firstPayment, 4);
    expect(result.schedule[359]!.balance).toBe(0);
    expect(result.schedule.reduce((sum, row) => sum + row.principal, 0)).toBeCloseTo(
      result.loan,
      4,
    );
  });
  it("supports zero interest and full down payment", () => {
    expect(calculateMortgage({ ...base, annualRate: 0 }).totalInterest).toBe(0);
    expect(calculateMortgage({ ...base, downPayment: base.price }).totalRepayment).toBe(0);
  });
  it("supports interest-only grace and declining principal payments", () => {
    const result = calculateMortgage({ ...base, graceMonths: 24, method: "principal" });
    expect(result.gracePayment).toBeCloseTo(16666.67, 2);
    expect(result.schedule[23]!.balance).toBe(result.loan);
    expect(result.firstPayment).toBeGreaterThan(result.lastPayment);
    expect(result.schedule[359]!.balance).toBe(0);
  });
  it("rejects invalid values", () => {
    for (const patch of [
      { price: NaN },
      { downPayment: -1 },
      { downPayment: 10000001 },
      { annualRate: -1 },
      { years: 0 },
      { graceMonths: 360 },
    ]) {
      expect(() => calculateMortgage({ ...base, ...patch })).toThrow(RangeError);
    }
  });
});
