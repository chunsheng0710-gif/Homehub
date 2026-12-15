import { z } from "zod";

export const founderOwner = z.object({ expectedOwner: z.string().uuid() }).strict();
export const adminChange = founderOwner
  .extend({
    targetId: z.string().uuid(),
    grant: z.boolean(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((data) => data.expectedOwner !== data.targetId, "不可變更自己的管理權限");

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
    audit: z
      .array(
        z.object({
          id: z.string().uuid(),
          actor_id: z.string().uuid(),
          target_id: z.string().uuid(),
          action: z.enum(["grant_admin", "revoke_admin"]),
          reason: z.string().min(1).max(500),
          created_at: z.string(),
        }),
      )
      .max(50),
  })
  .strict();

export const founderKey = (userId: string) => ["private", userId, "founder"] as const;

export function requireFounderSession(expected: string, actual: string, allowed: boolean) {
  if (expected !== actual || allowed !== true) throw new Error("創辦人授權驗證失敗");
}
