import { it, expect, vi } from "vitest";
import { type Home, matchAction, needInput, fits } from "./buyer-match";
import { exchange } from "./buyer-match.server";
const need = needInput.parse({
  city: "台中市",
  district: "西屯區",
  budget: 1500,
  rooms: 2,
  parking: true,
  age: 20,
  when: "半年內",
  high: false,
  light: true,
});
const home = {
  city: "臺中市",
  district: "西屯區",
  id: crypto.randomUUID(),
  transaction_type: "sale",
  price_twd: 15000000,
  area_ping: 25,
  bedrooms: 2,
  living_rooms: 1,
  bathrooms: 1,
  building_age_years: 20,
  has_parking: true,
  updated_at: "",
  title: "Fixture",
} satisfies Home;
it("requires explicit consent and rejects PII or mismatched geography", () => {
  expect(matchAction.safeParse({ op: "open", need }).success).toBe(false);
  for (const v of [
    { phone: "private" },
    { city: "台北市" },
    { district: "" },
    { budget: 0 },
    { rooms: -1 },
  ])
    expect(needInput.safeParse({ ...need, ...v }).success).toBe(false);
});
it("matches the inclusive price boundary in TWD and never guesses missing facts", () => {
  expect(fits(need, home)).toBe(true);
  for (const v of [
    { transaction_type: "rent" as const },
    { price_twd: 15000001 },
    { price_twd: 0 },
    { has_parking: false },
    { district: "南屯區" },
    { bedrooms: 1 },
    { building_age_years: 21 },
  ])
    expect(fits(need, { ...home, ...v })).toBe(false);
  expect(fits(need, { ...home, building_age_years: null } as unknown as Home)).toBe(false);
});
it("isolates anonymous requests and refuses stale and duplicate recommendations", () => {
  const b = exchange();
  b.open("buyer", need);
  const id = b.snapshot("buyer")!.id;
  expect(b.snapshot("other")).toBeNull();
  expect(b.discover("agent", home)).toEqual([{ id, need }]);
  expect(b.discover("buyer", home)).toEqual([]);
  expect(() => b.open("buyer", need)).toThrow();
  expect(() => b.send("buyer", home, id)).toThrow();
  expect(() => b.send("agent", { ...home, price_twd: 16000000 }, id)).toThrow();
  b.send("agent", home, id);
  expect(() => b.send("agent", { ...home, id: crypto.randomUUID() }, id)).toThrow();
  expect(() => b.review("other", id, home, true)).toThrow();
  expect(() => b.close("other", id)).toThrow();
  expect(b.read("buyer", id, [])).toEqual([]);
  expect(b.read("buyer", id, [{ ...home, price_twd: 16000000 }])).toEqual([]);
  b.review("buyer", id, home, true);
  expect(b.read("buyer", id, [home])).toEqual([{ home, accepted: true }]);
  b.review("buyer", id, home, false);
  expect(b.read("buyer", id, [home])).toEqual([]);
  expect(() => b.review("buyer", id, home, true)).toThrow();
  b.close("buyer", id);
  expect(b.snapshot("buyer")).toBeNull();
  expect(() => b.send("other", home, id)).toThrow();
});
it("expires and enforces burst limits", () => {
  vi.useFakeTimers();
  try {
    const b = exchange();
    b.open("buyer", need);
    vi.advanceTimersByTime(86400000);
    expect(b.snapshot("buyer")).toBeNull();
    for (let i = 0; i < 12; i++) {
      b.open("buyer", need);
      b.close("buyer", b.snapshot("buyer")!.id);
    }
    expect(() => b.open("buyer", need)).toThrow();
  } finally {
    vi.useRealTimers();
  }
});
