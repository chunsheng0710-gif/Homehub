// Decimal string conversion preserves even a single dollar on legacy listings.
export function listingPriceTwd(raw: string, mode: "sale" | "rent") {
  const value = raw.trim();
  if (!(mode === "sale" ? /^\d+(?:\.\d{1,4})?$/ : /^\d+$/).test(value)) return NaN;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(mode === "sale" ? whole + fraction.padEnd(4, "0") : whole);
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 100000000000 ? amount : NaN;
}
export function priceInput(twd: number, mode: "sale" | "rent") {
  if (mode === "rent") return String(twd);
  const digits = String(twd).padStart(5, "0");
  return (digits.slice(0, -4) + "." + digits.slice(-4)).replace(/0+$/, "").replace(/\.$/, "");
}
