import { describe, expect, it } from "vitest";
import { taiwanDate, viewingRequestMessage, viewingSlots } from "./viewing-request";

describe("viewing request", () => {
  const now = new Date("2026-12-27T16:01:00Z");
  it("uses Taiwan calendar date", () => {
    expect(taiwanDate(now)).toBe("2026-12-28");
  });
  it("creates a request, not a confirmed appointment", () => {
    expect(viewingRequestMessage("2026-12-29", viewingSlots[0], now)).toContain("尚未確認預約");
  });
  it("closes each slot at its Taiwan start and accepts the inclusive 30th day", () => {
    for (const [index, slot] of viewingSlots.entries()) {
      const start = Date.parse("2026-12-28T00:00:00+08:00") + [9, 13, 18][index]! * 3600000;
      expect(viewingRequestMessage("2026-12-28", slot, new Date(start - 1))).not.toBeNull();
      expect(viewingRequestMessage("2026-12-28", slot, new Date(start))).toBeNull();
    }
    expect(viewingRequestMessage("2027-01-27", viewingSlots[0], now)).not.toBeNull();
    expect(viewingRequestMessage("2027-01-28", viewingSlots[0], now)).toBeNull();
  });
  it("rejects past, invalid, distant dates and unknown slots", () => {
    for (const date of ["2026-12-27", "2027-02-30", "2027-03-01", ""]) {
      expect(viewingRequestMessage(date, viewingSlots[0], now)).toBeNull();
    }
    expect(viewingRequestMessage("2026-12-29", "invalid", now)).toBeNull();
  });
});
