import { z } from "zod";
import { founderOwner } from "@/lib/founder";

const uuid = z.string().uuid();
const reason = z.string().trim().min(1).max(500);
export const createPlanInput = founderOwner.extend({
  code: z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/),
  name: z.string().trim().min(1).max(80),
  reason,
});
export const appendPriceInput = founderOwner.extend({
  planId: uuid,
  price: z.number().int().min(0).max(1000000),
  quota: z.number().int().min(1).max(10000),
  days: z.number().int().min(1).max(366),
  effective: z.string().datetime(),
  reason,
});
export const archivePlanInput = founderOwner.extend({ planId: uuid, reason });

export const planRow = z.object({
  id: uuid,
  code: z.string(),
  name: z.string(),
  status: z.enum(["draft", "archived"]),
  created_at: z.string(),
});
export const priceRow = z.object({
  id: uuid,
  plan_id: uuid,
  version: z.number().int().positive(),
  price_twd: z.number().int().min(0).max(1000000),
  listing_quota: z.number().int().min(1).max(10000),
  duration_days: z.number().int().min(1).max(366),
  effective_at: z.string(),
  created_at: z.string(),
});
export const auditRow = z.object({
  id: uuid,
  actor_id: uuid,
  plan_id: uuid,
  price_id: uuid.nullable(),
  action: z.enum(["create_plan", "append_price", "archive_plan"]),
  reason,
  created_at: z.string(),
});
export const billingKey = (userId: string) => ["private", userId, "founder", "billing"] as const;

export function priceEffectiveUtc(value: string) {
  const time = new Date(value);
  if (!Number.isFinite(time.getTime()) || time.getTime() <= Date.now()) {
    throw new Error("生效時間必須在未來");
  }
  return time.toISOString();
}
