import { z } from "zod";

export const founderOwner = z.object({ expectedOwner: z.string().uuid() }).strict();
export const adminChange = founderOwner
  .extend({
    targetId: z.string().uuid(),
    grant: z.boolean(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((data) => data.expectedOwner !== data.targetId, "不可變更自己的管理權限");

export const memberStatusChange = founderOwner
  .extend({
    targetId: z.string().uuid(),
    from: z.enum(["active", "suspended"]),
    to: z.enum(["active", "suspended"]),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((data) => data.expectedOwner !== data.targetId && data.from !== data.to);

const count = z.number().int().nonnegative();
export const founderOverview = z
  .object({
    ownerId: z.string().uuid(),
    members: count,
    activeMembers: count,
    agents: count,
    admins: count,
    pendingApplications: count,
    publishedListings: count,
    viewing: z
      .object({ inquiries: count, requested: count, confirmed: count })
      .strict()
      .refine((v) => v.confirmed <= v.requested && v.requested <= v.inquiries)
      .optional(),
    audit: z
      .array(
        z.object({
          id: z.string().uuid(),
          actor_id: z.string().uuid(),
          target_id: z.string().uuid(),
          action: z.enum(["grant_admin", "revoke_admin", "suspend_member", "restore_member"]),
          reason: z.string().min(1).max(500),
          created_at: z.string(),
        }),
      )
      .max(50),
  })
  .strict();

export const founderMemberSearch = founderOwner
  .extend({ query: z.string().trim().min(2).max(100) })
  .strict();

export const founderMemberResults = z
  .object({
    ownerId: z.string().uuid(),
    members: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            display_name: z.string(),
            status: z.enum(["active", "suspended"]),
            created_at: z.string(),
            roles: z.array(z.enum(["consumer", "agent", "admin"])).max(3),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();

export const listingModerationChange = founderOwner.extend({
  listingId: z.string().uuid(),
  block: z.boolean(),
  reason: z.string().trim().min(1).max(500),
});

export const founderOperationsResults = z
  .object({
    ownerId: z.string().uuid(),
    agents: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            display_name: z.string(),
            status: z.enum(["active", "suspended"]),
            qualification: z.enum(["pending", "approved", "rejected", "needs_revision"]),
            brokerage_name: z.string().nullable(),
            founding_slot: z.number().int().nullable(),
            ends_at: z.string().nullable(),
          })
          .strict(),
      )
      .max(20),
    listings: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            agent_id: z.string().uuid(),
            title: z.string(),
            city: z.string(),
            district: z.string(),
            transaction_type: z.enum(["sale", "rent"]),
            status: z.enum(["draft", "published", "unlisted"]),
            visible: z.boolean(),
            blocked: z.boolean(),
            moderation_audit: z
              .array(
                z
                  .object({
                    id: z.string().uuid(),
                    actor_id: z.string().uuid(),
                    action: z.enum(["block", "release"]),
                    reason: z.string().min(1).max(500),
                    created_at: z.string(),
                  })
                  .strict(),
              )
              .max(5),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();

export const founderKey = (userId: string) => ["private", userId, "founder"] as const;

export function requireFounderSession(expected: string, actual: string, allowed: boolean) {
  if (expected !== actual || allowed !== true) throw new Error("創辦人授權驗證失敗");
}
