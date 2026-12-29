import { z } from "zod";
const number = z.number().int().nonnegative();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const metrics = z
  .object({
    id: z.string().uuid(),
    views: z.array(number).length(30),
    saved: number,
    contacts: number,
    bookings: number,
    day,
  })
  .strict();
export const overview = z
  .object({ day, members: number, agents: number, newListings: number, offline: number })
  .strict();
export const line = z.string().regex(/^@[A-Za-z0-9._-]{3,32}$/);
export const drops = z
  .array(
    z
      .object({
        id: z.string().uuid(),
        transaction_type: z.enum(["sale", "rent"]),
        price_twd: number.positive(),
        prior_price: number.positive(),
        title: z.string(),
        city: z.string(),
        district: z.string(),
        changed: z.string().datetime({ offset: true }),
      })
      .strict()
      .refine((r) => r.price_twd < r.prior_price),
  )
  .max(100);
export function median(values: number[]) {
  const sorted = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2
  );
}
