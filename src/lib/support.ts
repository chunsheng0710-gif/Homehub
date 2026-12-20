import { z } from "zod";

export const supportCategories = ["support", "report", "appeal", "privacy"] as const;
export const supportLabels = {
  support: "一般客服",
  report: "物件檢舉",
  appeal: "申訴",
  privacy: "個資權利",
} as const;

export const supportOwner = z.object({ expectedOwner: z.string().uuid() }).strict();
export const supportRead = supportOwner.extend({ founder: z.boolean() });
export const supportCreate = supportOwner
  .extend({
    category: z.enum(supportCategories),
    listingId: z.string().uuid().nullable(),
    message: z.string().trim().min(10).max(1000),
  })
  .refine((value) => value.category === "report" || value.listingId === null);

export const supportResolve = supportOwner
  .extend({
    ticketId: z.string().uuid(),
    from: z.enum(["open", "in_review"]),
    to: z.enum(["in_review", "resolved"]),
    response: z.string().trim().min(1).max(1000),
  })
  .refine((value) => value.from === "open" || value.to === "resolved");
