import { z } from "zod";

export const dashboardInput = z
  .object({
    status: z.enum(["all", "draft", "published", "unlisted"]),
    page: z.number().int().min(0).max(10000),
  })
  .strict();

export const publicationInput = z.discriminatedUnion("publish", [
  z
    .object({
      listingId: z.string().uuid(),
      expectedOwner: z.string().uuid(),
      publish: z.literal(false),
    })
    .strict(),
  z
    .object({
      listingId: z.string().uuid(),
      expectedOwner: z.string().uuid(),
      publish: z.literal(true),
      rights: z.literal("mandate-signed-ad-v2"),
      version: z.string().datetime({ offset: true }),
    })
    .strict(),
]);

export function requireApprovedAgent(role: boolean, status: string | null) {
  if (!role || status !== "approved") throw new Error("需要有效房仲資格");
}

export function listingAllowance(
  benefit: { starts_at: string; ends_at: string; max_concurrent_listings: number } | null,
  published: number,
  now: number,
) {
  const start = benefit ? Date.parse(benefit.starts_at) : NaN;
  const end = benefit ? Date.parse(benefit.ends_at) : NaN;
  const active = Boolean(benefit && start <= now && now < end);
  const limit = active ? benefit!.max_concurrent_listings : 0;
  return {
    active,
    limit,
    remaining: Math.max(0, limit - published),
    daysRemaining: active ? Math.ceil((end - now) / 86400000) : 0,
  };
}
