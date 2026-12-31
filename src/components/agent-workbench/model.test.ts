import { describe, expect, it } from "vitest";
import {
  appointmentIcs,
  appointmentWindow,
  daysUntil,
  filterInventory,
  reviewSummary,
  type Appointment,
  type InventoryRow,
} from "./model";
const id = "10000000-0000-4000-8000-000000000001";
const today = "2026-12-31";
const confirmed: Appointment = {
  id,
  status: "read",
  listing_visible: true,
  booking: { status: "confirmed", day: "2027-01-01", slot: 0, nextDay: null, nextSlot: null },
};
describe("isolated workbench model", () => {
  it("does not disclose review credentials or mistake unavailable data for a verified decision", () => {
    expect(reviewSummary(id, null)).toEqual({
      id,
      state: "unknown",
      valid: false,
      mandateEnd: null,
    });
    const summary = reviewSummary(id, {
      version: "v",
      valid: false,
      current: true,
      decision: null,
      fields: {
        mandateEnd: "2027-01-01",
        mandate: "private",
        signature: "private",
        broker: "private",
      },
    });
    expect(summary).toEqual({ id, state: "pending", valid: false, mandateEnd: "2027-01-01" });
    expect(
      reviewSummary(id, { version: "v", valid: true, current: false, decision: "approve" }).state,
    ).toBe("changed");
    expect(
      reviewSummary(id, { version: "v", valid: false, current: true, decision: "return" }).state,
    ).toBe("returned");
  });
  it("calculates local-date reminders, including invalid dates and year boundaries", () => {
    expect(daysUntil("2027-01-01", today)).toBe(1);
    expect(daysUntil("2026-12-30", today)).toBe(-1);
    expect(daysUntil("2026-02-31", today)).toBeNull();
    expect(daysUntil(null, today)).toBeNull();
  });
  it("filters a bounded page without changing source data or confusing unknown reviews", () => {
    const first: InventoryRow = {
      id,
      title: "隔離測試屋",
      status: "draft",
      transaction_type: "sale",
      price_twd: 5000000,
      area_ping: 10,
      updated_at: "2026-12-30",
      photoCount: null,
      visible: false,
    };
    const rows = [first, { ...first, id: "b", title: "第二間", price_twd: 1000000 }];
    const reviews = [
      reviewSummary(id, {
        version: "v",
        current: true,
        valid: false,
        decision: null,
        fields: { mandateEnd: "2027-01-03" },
      }),
    ];
    const filters = { search: "", mode: "all", review: "all", sort: "low", dueOnly: false };
    expect(filterInventory(rows, reviews, filters, today).map((r) => r.id)).toEqual(["b", id]);
    expect(filterInventory(rows, reviews, { ...filters, dueOnly: true }, today)).toEqual([first]);
    expect(
      filterInventory(rows, reviews, { ...filters, review: "unknown" }, today).map((r) => r.id),
    ).toEqual(["b"]);
    expect(rows[0]?.id).toBe(id);
  });
  it("filters local day, ISO week and month windows and only exports confirmed eligible appointments", () => {
    expect(appointmentWindow([confirmed], today, "day")).toEqual([]);
    expect(appointmentWindow([confirmed], today, "week")).toEqual([confirmed]);
    expect(appointmentWindow([confirmed], today, "month")).toEqual([]);
    const ics = appointmentIcs(confirmed, new Date("2026-12-31T12:00:00Z"));
    expect(ics).toContain("DTSTART:20270101T010000Z");
    expect(ics).toContain("DTEND:20270101T040000Z");
    expect(ics).not.toContain("LOCATION");
    for (const status of ["requested", "proposed", "declined", "cancelled"]) {
      expect(
        appointmentIcs({ ...confirmed, booking: { ...confirmed.booking!, status } }),
      ).toBeNull();
    }
    expect(appointmentIcs({ ...confirmed, status: "withdrawn" })).toBeNull();
    expect(appointmentIcs({ ...confirmed, listing_visible: false })).toBeNull();
    expect(
      appointmentIcs({ ...confirmed, booking: { ...confirmed.booking!, slot: 9 } }),
    ).toBeNull();
  });
});
