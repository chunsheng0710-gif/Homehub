// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { analyticsEnabled, makeDailyVisitor, receiveAnalytics } from "./analytics.server";
const secret = "isolated-fixture-" + "a".repeat(32);
const event = {
  event: "page-home",
  visitor: "11111111-1111-4111-8111-111111111111",
  id: "22222222-2222-4222-8222-222222222222",
  source: "direct",
  city: null,
  consent: true,
};
function request(data: unknown = event, headers: Record<string, string> = {}) {
  return new Request("https://arelvoni.onrender.com/api/data5/analytics", {
    method: "POST",
    headers: {
      origin: "https://arelvoni.onrender.com",
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0",
      ...headers,
    },
    body: JSON.stringify(data),
  });
}
describe("privacy-friendly analytics admission", () => {
  it("requires opt-in flag and strong secret; does not persist an IP or token", async () => {
    expect(analyticsEnabled(secret, "0")).toBe(false);
    expect(analyticsEnabled("short", "1")).toBe(false);
    const ingest = vi.fn(async () => true);
    expect((await receiveAnalytics(request(), secret, false, ingest)).status).toBe(503);
    expect((await receiveAnalytics(request(), secret, true, ingest)).status).toBe(204);
    expect(ingest).toHaveBeenCalledOnce();
    const data = ingest.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(data[0]).not.toHaveProperty("visitor");
    expect(data[0]).not.toHaveProperty("ip");
    expect(data[0]["hash"]).toMatch(/^[a-f0-9]{64}$/);
    expect(makeDailyVisitor(secret, event.visitor, "2026-12-30")).not.toBe(
      makeDailyVisitor(secret, event.visitor, "2026-12-31"),
    );
  });
  it("rejects monitoring, automation, sensitive fields, forged origins and oversized bodies", async () => {
    const ingest = vi.fn(async () => true);
    for (const h of [
      { origin: "https://example.org" },
      { "sec-gpc": "1" },
      { dnt: "1" },
      { "x-arelvoni-monitor": "1" },
      { "user-agent": "HeadlessChrome" },
      { "x-arelvoni-test": "1" },
    ])
      expect(
        (await receiveAnalytics(request(event, h as Record<string, string>), secret, true, ingest))
          .status,
      ).toBe(403);
    for (const data of [
      { ...event, query: "sensitive" },
      { ...event, consent: false },
      { ...event, event: "registration" },
      { ...event, city: "private address" },
      { ...event, extra: "x".repeat(2048) },
    ])
      expect((await receiveAnalytics(request(data), secret, true, ingest)).status).toBe(400);
    expect(ingest).not.toHaveBeenCalled();
  });
  it("never claims success when persistence fails", async () => {
    const ingest = vi.fn(async () => {
      throw new Error("db off");
    });
    expect((await receiveAnalytics(request(), secret, true, ingest)).status).toBe(503);
  });
});
