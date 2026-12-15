import { z } from "zod";
import { founderOwner } from "@/lib/founder";

const uuid = z.string().uuid();
const reason = z.string().trim().min(1).max(500);
const count = z.number().int().nonnegative();
export const createSubscriptionInput = founderOwner.extend({
  agentId: uuid,
  priceId: uuid,
  starts: z.string().datetime(),
  reason,
});
export const cancelSubscriptionInput = founderOwner.extend({ subscriptionId: uuid, reason });
export const subscriptionRow = z.object({
  id: uuid,
  agent_id: uuid,
  price_id: uuid,
  starts_at: z.string(),
  ends_at: z.string(),
  status: z.enum(["draft", "cancelled"]),
  created_at: z.string(),
});
export const subscriptionAudit = z.object({
  id: uuid,
  subscription_id: uuid,
  actor_id: uuid,
  action: z.enum(["create_draft", "cancel_draft"]),
  reason,
  created_at: z.string(),
});
export const quotaPreview = z
  .object({
    ownerId: uuid,
    subscriptionId: uuid,
    status: z.enum(["draft", "cancelled"]),
    priceTwd: count.max(1000000),
    priceVersion: count.min(1),
    durationDays: count.min(1).max(366),
    startsAt: z.string(),
    endsAt: z.string(),
    publishedCount: count,
    draftQuota: count.min(1).max(10000),
    draftRemaining: count,
    actualQuota: count,
    actualRemaining: count,
    grantsEntitlement: z.literal(false),
  })
  .strict();
export type QuotaPreview = z.infer<typeof quotaPreview>;
export const subscriptionKey = (id: string, mode: "founder" | "own") =>
  ["private", id, "subscriptions", mode] as const;

export function verifyPreview(value: unknown, owner: string, subscription: string) {
  const row = quotaPreview.parse(value);
  if (row.ownerId !== owner || row.subscriptionId !== subscription) {
    throw new Error("訂閱身分不符");
  }
  return row;
}
