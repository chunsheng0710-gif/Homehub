export type ReviewSummary = {
  id: string;
  state: "not-submitted" | "pending" | "returned" | "approved" | "revoked" | "changed" | "unknown";
  valid: boolean;
  mandateEnd: string | null;
};
export type InventoryRow = {
  id: string;
  title: string;
  status: string;
  transaction_type: string;
  price_twd: number;
  area_ping: number;
  updated_at: string;
  photoCount: number | null;
  visible: boolean | null;
};
export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function daysUntil(day: string | null, today: string): number | null {
  if (!isDate(day) || !isDate(today)) return null;
  return (Date.parse(day) - Date.parse(today)) / 86400000;
}
export function reviewSummary(id: string, input: unknown): ReviewSummary {
  const unknown: ReviewSummary = { id, state: "unknown", valid: false, mandateEnd: null };
  if (!input || typeof input !== "object") return unknown;
  const r = input as Record<string, unknown>;
  if (
    typeof r["valid"] !== "boolean" ||
    typeof r["current"] !== "boolean" ||
    !(r["version"] === null || typeof r["version"] === "string")
  )
    return unknown;
  const fields = r["fields"] as Record<string, unknown> | null;
  const mandateEnd = isDate(fields?.["mandateEnd"]) ? fields["mandateEnd"] : null;
  let state: ReviewSummary["state"] = "unknown";
  if (r["version"] === null) state = "not-submitted";
  else if (!r["current"]) state = "changed";
  else if (r["decision"] === null) state = "pending";
  else if (r["decision"] === "return") state = "returned";
  else if (r["decision"] === "approve") state = "approved";
  else if (r["decision"] === "revoke") state = "revoked";
  return { id, state, valid: r["valid"], mandateEnd };
}
export function filterInventory<T extends InventoryRow>(
  rows: T[],
  reviews: ReviewSummary[],
  filters: { search: string; mode: string; review: string; sort: string; dueOnly: boolean },
  today: string,
): T[] {
  const lookup = new Map(reviews.map((r) => [r.id, r]));
  return rows
    .filter((row) => {
      const review = lookup.get(row.id);
      const days = daysUntil(review?.mandateEnd ?? null, today);
      return (
        (!filters.search.trim() ||
          row.title.toLocaleLowerCase().includes(filters.search.trim().toLocaleLowerCase())) &&
        (filters.mode === "all" || row.transaction_type === filters.mode) &&
        (filters.review === "all" || (review?.state ?? "unknown") === filters.review) &&
        (!filters.dueOnly || (days !== null && days <= 7))
      );
    })
    .sort((a, b) => {
      if (filters.sort === "low") return a.price_twd - b.price_twd || a.id.localeCompare(b.id);
      if (filters.sort === "high") return b.price_twd - a.price_twd || a.id.localeCompare(b.id);
      return b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id);
    });
}
export type Appointment = {
  id: string;
  status: string;
  listing_visible: boolean;
  booking?:
    | {
        status: string;
        day: string;
        slot: number;
        nextDay: string | null;
        nextSlot: number | null;
      }
    | undefined;
};
export type CalendarMode = "day" | "week" | "month";
export function appointmentWindow<T extends Appointment>(
  rows: T[],
  day: string,
  mode: CalendarMode,
): T[] {
  if (!isDate(day)) return [];
  const d = new Date(day + "T00:00:00Z");
  const start =
    mode === "week" ? Date.parse(day) - ((d.getUTCDay() + 6) % 7) * 86400000 : Date.parse(day);
  return rows
    .filter((r) => {
      const date = r.booking?.day;
      if (!isDate(date)) return false;
      if (mode === "month") return date.slice(0, 7) === day.slice(0, 7);
      return (
        Date.parse(date) >= start && Date.parse(date) < start + (mode === "week" ? 7 : 1) * 86400000
      );
    })
    .sort(
      (a, b) =>
        a.booking!.day.localeCompare(b.booking!.day) ||
        a.booking!.slot - b.booking!.slot ||
        a.id.localeCompare(b.id),
    );
}
export function appointmentIcs(row: Appointment, now = new Date()): string | null {
  const b = row.booking;
  if (
    !b ||
    b.status !== "confirmed" ||
    !row.listing_visible ||
    ["withdrawn", "closed"].includes(row.status) ||
    !isDate(b.day) ||
    !/^[0-9a-f-]{36}$/i.test(row.id)
  )
    return null;
  const slots = [
    ["090000", "120000"],
    ["130000", "170000"],
    ["180000", "200000"],
  ];
  const window = slots[b.slot];
  if (!window) return null;
  const utc = (time: string) =>
    new Date(b.day + "T" + time.slice(0, 2) + ":00:00+08:00")
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ARELVONI//Viewing//ZH-TW",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + row.id + "@arelvoni.invalid",
    "DTSTAMP:" +
      now
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, ""),
    "DTSTART:" + utc(window[0]!),
    "DTEND:" + utc(window[1]!),
    "SUMMARY:ARELVONI 看房時段",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
