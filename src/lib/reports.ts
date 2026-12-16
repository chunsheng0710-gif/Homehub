import { z } from "zod";

const owner = z.object({ expectedOwner: z.string().uuid() }).strict();
export const reportStatus = z.enum(["open", "reviewing", "resolved", "dismissed"]);
export const reportSubject = z.enum(["listing", "agent"]);
export const reportCategory = z.enum(["misleading", "scam", "harassment", "privacy", "other"]);
export const reportCreate = owner.extend({
  listingId: z.string().uuid(),
  subject: reportSubject,
  category: reportCategory,
  detail: z.string().trim().min(10).max(1000),
});
export const reportOwner = owner;
export const reportQueue = owner.extend({ status: reportStatus });
export const reportReview = owner.extend({
  reportId: z.string().uuid(),
  from: reportStatus,
  to: reportStatus,
  reason: z.string().trim().min(1).max(500),
});
const row = z
  .object({
    id: z.string().uuid(),
    listing_id: z.string().uuid(),
    subject: reportSubject,
    category: reportCategory,
    detail: z.string().max(1000),
    status: reportStatus,
    created_at: z.string(),
    updated_at: z.string(),
  })
  .strict();
const audit = z
  .object({
    id: z.string().uuid(),
    actor_id: z.string().uuid(),
    from_status: reportStatus,
    to_status: reportStatus,
    reason: z.string().min(1).max(500),
    created_at: z.string(),
  })
  .strict();
export const ownReportResults = z
  .object({ ownerId: z.string().uuid(), reports: z.array(row).max(50) })
  .strict();
export const founderReportResults = z
  .object({
    ownerId: z.string().uuid(),
    reports: z.array(row.extend({ audit: z.array(audit).max(5) })).max(50),
  })
  .strict();
export type ReportStatus = z.infer<typeof reportStatus>;

export const reportStatusNames = {
  open: "待受理",
  reviewing: "審查中",
  resolved: "已處理",
  dismissed: "已駁回",
} as const;
export const reportSubjectNames = { listing: "物件", agent: "負責房仲" } as const;
export const reportCategoryNames = {
  misleading: "資訊不實",
  scam: "疑似詐騙",
  harassment: "不當騷擾",
  privacy: "隱私侵犯",
  other: "其他",
} as const;

export function reportTransitions(status: ReportStatus): ReportStatus[] {
  if (status === "open") return ["reviewing", "dismissed"];
  if (status === "reviewing") return ["resolved", "dismissed"];
  return [];
}
