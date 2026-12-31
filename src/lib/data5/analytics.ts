import { z } from "zod";
import { ADMINISTRATIVE_CITIES } from "@/data/administrative-areas";

export const events = [
  "page-home",
  "page-buy",
  "page-rent",
  "search",
  "property-view",
  "favorite",
  "inquiry",
  "registration",
  "booking",
  "listing-published",
] as const;
export const publicEvents = [
  "page-home",
  "page-buy",
  "page-rent",
  "search",
  "property-view",
] as const;
export const origins = ["direct", "search", "social", "other"] as const;
export const anonymousEvent = z
  .object({
    event: z.enum(publicEvents),
    visitor: z.string().uuid(),
    id: z.string().uuid(),
    source: z.enum(origins),
    city: z
      .string()
      .refine((v) => ADMINISTRATIVE_CITIES.includes(v))
      .nullable(),
    consent: z.literal(true),
  })
  .strict();
export type AnonymousEvent = z.infer<typeof anonymousEvent>;
export const aggregateSchema = z
  .object({
    enabledSince: z.string().datetime({ offset: true }),
    days: z
      .array(
        z
          .object({
            day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            sessions: z.number().int().nonnegative(),
            views: z.number().int().nonnegative(),
            searches: z.number().int().nonnegative(),
            sources: z.array(
              z.object({ source: z.enum(origins), count: z.number().int().nonnegative() }).strict(),
            ),
            regions: z.array(
              z.object({ city: z.string(), count: z.number().int().nonnegative() }).strict(),
            ),
          })
          .strict(),
      )
      .max(35),
  })
  .strict();
export const taipeiDay = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
