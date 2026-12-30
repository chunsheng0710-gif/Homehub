import { it, expect } from "vitest";
import { picks, ratio } from "./member-picks";
const time = "2026-01-02T00:00:00Z";
const rows = ["2026-01-02T08:00:01+08:00", time, null, "invalid"].map((published_at, i) => ({
  published_at,
  id: String(i),
  price_twd: 4 - i,
}));
it("counts only strictly newer publications in the same instant reference", () => {
  expect(picks(rows, time, [], "new").shown.map((m) => m.listing.id)).toEqual(["0"]);
  expect(picks(rows, "invalid", [], "new").recent).toBe(0);
});
it("prioritizes unsaved listings, preserves input, limits and counts the full window", () => {
  expect(picks(rows, time, ["0"], "latest").shown[0]!.listing.id).toBe("1");
  expect(picks(rows, time, [], "budget").shown[0]!.listing.id).toBe("3");
  expect(rows[0]!.id).toBe("0");
  const many = picks(
    Array.from({ length: 10 }, (_, i) => ({ ...rows[0]!, id: String(i) })),
    time,
    [],
    "latest",
  );
  expect(many.recent).toBe(10);
  expect(many.shown).toHaveLength(5);
});
it("does not invent conversion when there is no valid cohort", () => {
  expect(ratio(0, 0)).toBeNull();
  expect(ratio(3, 2)).toBeNull();
  expect(ratio(1, 3)).toBe("33.3%");
});
