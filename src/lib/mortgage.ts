export type MortgageInput = {
  price: number;
  downPayment: number;
  annualRate: number;
  years: number;
  graceMonths: number;
  method: "annuity" | "principal";
};

export function calculateMortgage(input: MortgageInput) {
  const { price, downPayment, annualRate, years, graceMonths, method } = input;
  const months = years * 12;
  if (
    ![price, downPayment, annualRate, years, graceMonths].every(Number.isFinite) ||
    price <= 0 ||
    price > 1e10 ||
    downPayment < 0 ||
    downPayment > price ||
    annualRate < 0 ||
    annualRate > 100 ||
    !Number.isInteger(years) ||
    years < 1 ||
    years > 50 ||
    !Number.isInteger(graceMonths) ||
    graceMonths < 0 ||
    graceMonths >= months ||
    (method !== "annuity" && method !== "principal")
  ) {
    throw new RangeError("Invalid mortgage inputs");
  }
  const loan = price - downPayment;
  const rate = annualRate / 1200;
  const term = months - graceMonths;
  const regular = rate === 0 ? loan / term : (loan * rate) / -Math.expm1(-term * Math.log1p(rate));
  let balance = loan;
  let totalInterest = 0;
  const schedule = Array.from({ length: months }, (_, index) => {
    const interest = balance * rate;
    const principal =
      index < graceMonths
        ? 0
        : index === months - 1
          ? balance
          : Math.min(
              balance,
              Math.max(0, method === "principal" ? loan / term : regular - interest),
            );
    balance = Math.max(0, balance - principal);
    totalInterest += interest;
    return { month: index + 1, payment: principal + interest, principal, interest, balance };
  });
  return {
    loan,
    gracePayment: graceMonths ? loan * rate : 0,
    firstPayment: schedule[graceMonths]!.payment,
    lastPayment: schedule[months - 1]!.payment,
    totalInterest,
    totalRepayment: loan + totalInterest,
    schedule,
  };
}
