// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { chatFor, sendQuick, clearChat } from "./quick-replies.server";
import { sendInput, followWindow, type SendInput } from "./quick-replies";
function setup() {
  const id = randomUUID();
  const row = {
    id,
    listing_id: randomUUID(),
    listing_visible: true,
    status: "new" as const,
    message: null,
    created_at: "",
    updated_at: "",
  };
  const first: SendInput = {
    scope: "consumer",
    expectedOwner: randomUUID(),
    nonce: randomUUID(),
    inquiryId: id,
    choice: 0,
  };
  const reply: SendInput = {
    ...first,
    expectedOwner: randomUUID(),
    nonce: randomUUID(),
    scope: "agent",
  };
  return { row, first, reply };
}
afterEach(() => vi.useRealTimers());
it("rejects unknown, hidden, closed, withdrawn or uninitiated threads", () => {
  const { row, first, reply } = setup();
  expect(sendQuick(reply, [row])).toBe(false);
  expect(sendQuick(first, [setup().row])).toBe(false);
  expect(sendQuick(first, [{ ...row, listing_visible: false }])).toBe(false);
  for (const status of ["withdrawn", "closed"] as const)
    expect(sendQuick(first, [{ ...row, status }])).toBe(false);
  expect(sendInput.safeParse({ ...first, text: "private" }).success).toBe(false);
  expect(sendInput.safeParse({ ...first, choice: 4 }).success).toBe(false);
});
it("deduplicates retries, hides nonces and identities, clears on withdrawal", () => {
  const { row, first, reply } = setup();
  for (const d of [first, first, reply]) expect(sendQuick(d, [row])).toBe(true);
  expect(chatFor(row)).toEqual(
    [first, reply].map(({ scope, choice }) => ({ scope, choice, at: expect.any(Number) })),
  );
  expect(chatFor({ ...row, status: "closed" })).toEqual([]);
  clearChat(row.id);
  expect(chatFor(row)).toEqual([]);
});
it("limits sends and expires consent after 30 minutes", () => {
  vi.useFakeTimers();
  const { row, first, reply } = setup();
  for (let i = 0; i < 7; i++)
    expect(sendQuick({ ...first, nonce: randomUUID() }, [row])).toBe(i < 6);
  vi.advanceTimersByTime(1800000);
  expect(chatFor(row)).toEqual([]);
  expect(sendQuick(reply, [row])).toBe(false);
});
it("classifies active callbacks across year boundary", () => {
  const group = (d: string | null, s = "contacted") => followWindow(d, s, "2026-12-30");
  expect(group("2026-12-29")).toBe("逾期");
  expect(group("2026-12-30")).toBe("今天");
  expect(group("2027-01-06")).toBe("未來七天");
  expect(group("2027-01-07")).toBeNull();
  expect(group(null)).toBeNull();
  expect(group("2026-12-29", "closed")).toBeNull();
});
