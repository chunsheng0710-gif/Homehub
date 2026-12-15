import type { Listing, TransactionType } from "@/types/listing";

const n = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 1 });

/** Sale: 18,800,000 → "1,880萬". Rent: 25,000 → "NT$25,000/月". */
export function formatPrice(price: number, type: TransactionType): string {
  if (type === "rent") return `NT$${new Intl.NumberFormat("zh-TW").format(price)}/月`;
  return `${n.format(price / 10_000)}萬`;
}

/** 34.5 → "34.5 坪" */
export function formatArea(ping: number): string {
  return `${n.format(ping)} 坪`;
}

/** 3,2,2 → "3房2廳2衛" */
export function formatLayout(bed: number, living: number, bath: number): string {
  return `${bed}房${living}廳${bath}衛`;
}

/** Missing values are not zero; preserve a supplied zero as a real value. */
export function formatOptionalArea(ping?: number | null): string {
  return ping != null && Number.isFinite(ping) ? formatArea(ping) : "未提供";
}

export function formatManagementFee(
  amount?: number | null,
  frequency?: Listing["managementFeeFrequency"],
): string {
  if (amount == null || !Number.isFinite(amount)) return "未提供";
  const suffix = frequency
    ? { monthly: "/月", quarterly: "/季", yearly: "/年", per_ping_monthly: "/坪/月" }[frequency]
    : "（計費週期未提供）";
  return `NT$${n.format(amount)}${suffix}`;
}

/** ISO calendar dates are displayed without timezone conversions. */
export function formatListingDate(value?: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "未提供";
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    return "未提供";
  return value.replaceAll("-", "/");
}
