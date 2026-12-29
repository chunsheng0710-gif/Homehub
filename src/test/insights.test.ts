import { expect, it } from "vitest";
import { agentQrMatrix, listingQrMatrix } from "@/lib/listing-qr";
import { agentCardUrl } from "@/lib/agent-pro";
import { metrics, drops, line, median } from "@/lib/insights";
const id = "71000000-0000-4000-8000-000000000001";
it("only encodes canonical public card URLs", () => {
  const url = agentCardUrl(id);
  expect(agentQrMatrix(url)).toHaveLength(33);
  expect(() => agentQrMatrix(url + "&x=secret")).toThrow();
  expect(() => listingQrMatrix(url)).toThrow();
  expect(() => agentQrMatrix(url.replace("arelvoni", "others"))).toThrow();
});
it("filters unknown values and handles even and odd sample counts", () => {
  expect(median([0, -2, NaN])).toBeNull();
  expect(median([3, 4, 1, 8])).toBe(3.5);
  expect(median([4, 5, 1])).toBe(4);
});
it("never interprets missing history, increases or private fields as a drop", () => {
  const r = {
    id,
    transaction_type: "sale",
    price_twd: 90,
    prior_price: 100,
    title: "test",
    city: "台中市",
    district: "西區",
    changed: "2026-12-29T12:00:00+00:00",
  };
  expect(drops.safeParse([r]).success).toBe(true);
  for (const item of [
    { ...r, price_twd: 101 },
    { ...r, price_twd: 100 },
    { ...r, prior_price: null },
    { ...r, user_id: id },
  ])
    expect(drops.safeParse([item]).success).toBe(false);
});
it("rejects invalid daily aggregates and non-official contact formats", () => {
  expect(
    metrics.safeParse({ id, day: "2026-12-29", saved: 1, views: [0], contacts: 0, bookings: 0 })
      .success,
  ).toBe(false);
  expect(line.safeParse("@official").success).toBe(true);
  for (const v of ["https://example.test", "@foo?text=abc", "personal", "@../foo"])
    expect(line.safeParse(v).success).toBe(false);
});
