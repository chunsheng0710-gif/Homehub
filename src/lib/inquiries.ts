import { z } from "zod";

const owner = z.object({ expectedOwner: z.string().uuid() }).strict();
export const inquiryStatus = z.enum(["new", "read", "closed", "withdrawn"]);
export const inquiryScope = z.enum(["consumer", "agent"]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const slot = z.number().int().min(0).max(2);
const schedule = z.object({ day, slot }).strict();
export const booking = schedule.extend({
  status: z.enum(["requested", "proposed", "confirmed", "declined", "cancelled"]),
  revision: z.number().int().nonnegative(),
  nextDay: day.nullable(),
  nextSlot: slot.nullable(),
});
export type Booking = z.infer<typeof booking>;
export const viewingChange = owner
  .extend({
    inquiryId: z.string().uuid(),
    revision: z.number().int().nonnegative(),
    action: z.enum(["confirm", "decline", "propose", "accept", "reject", "cancel"]),
    proposal: schedule.optional(),
  })
  .refine((v) => (v.action === "propose") === Boolean(v.proposal));
export type ViewingAction = z.infer<typeof viewingChange>["action"];
export const inquiryCreate = owner.extend({
  listingId: z.string().uuid(),
  message: z.string().trim().min(5).max(1000),
  viewing: schedule.optional(),
  consent: z.literal("inquiry-v1"),
});
export const inquiryRead = owner.extend({ scope: inquiryScope });
export const inquiryUpdate = owner.extend({
  inquiryId: z.string().uuid(),
  from: inquiryStatus,
  to: inquiryStatus,
});
export const inquiryResults = z
  .object({
    ownerId: z.string().uuid(),
    scope: inquiryScope,
    inquiries: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            listing_id: z.string().uuid(),
            status: inquiryStatus,
            message: z.string().max(1000).nullable(),
            created_at: z.string(),
            updated_at: z.string(),
            booking: booking.optional(),
            listing_visible: z.boolean(),
          })
          .strict(),
      )
      .max(50),
  })
  .strict();
export type InquiryScope = z.infer<typeof inquiryScope>;
export type InquiryStatus = z.infer<typeof inquiryStatus>;

export function inquiryTransitions(scope: InquiryScope, status: InquiryStatus): InquiryStatus[] {
  if (scope === "consumer") return status === "withdrawn" ? [] : ["withdrawn"];
  if (status === "new") return ["read", "closed"];
  if (status === "read") return ["closed"];
  return [];
}
