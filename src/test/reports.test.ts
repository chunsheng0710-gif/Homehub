import { describe, expect, it } from "vitest";
import { founderReportResults, reportCreate, reportTransitions } from "@/lib/reports";

const a = "94000000-0000-4000-8000-000000000001";
const b = "94000000-0000-4000-8000-000000000002";
describe("report validation", () => {
  it("validates report detail and rejects forged identities", () => {
    const report = {
      expectedOwner: a,
      listingId: b,
      subject: "listing",
      category: "scam",
      detail: "synthetic report",
    };
    expect(reportCreate.safeParse(report).success).toBe(true);
    expect(reportCreate.safeParse({ ...report, detail: "short" }).success).toBe(false);
    expect(reportCreate.safeParse({ ...report, reporterId: b }).success).toBe(false);
  });

  it("allows only explicit report transitions", () => {
    expect(reportTransitions("open")).toEqual(["reviewing", "dismissed"]);
    expect(reportTransitions("reviewing")).toEqual(["resolved", "dismissed"]);
    expect(reportTransitions("resolved")).toEqual([]);
    expect(reportTransitions("dismissed")).toEqual([]);
  });

  it("rejects extra reporter identifiers in the founder projection", () => {
    const report = {
      id: a,
      listing_id: b,
      subject: "listing",
      category: "scam",
      detail: "synthetic report",
      status: "open",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      audit: [],
    };
    expect(founderReportResults.safeParse({ ownerId: b, reports: [report] }).success).toBe(true);
    const leaked = { ...report, reporter_id: a };
    expect(founderReportResults.safeParse({ ownerId: b, reports: [leaked] }).success).toBe(false);
  });
});
