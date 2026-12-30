import { z } from "zod";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { normalizeCity, normalizeDistrict } from "@/lib/location";
import type { PublicListing } from "@/lib/public-listings";

export const timeframes = ["時間彈性", "三個月內", "半年內", "一年內"] as const;
export const needInput = z
  .object({
    city: z.string().max(10),
    district: z.string().max(10),
    budget: z.number().int().positive().max(1000000),
    rooms: z.number().int().min(0).max(10),
    age: z.number().int().min(0).max(100).nullable(),
    parking: z.boolean(),
    high: z.boolean(),
    light: z.boolean(),
    when: z.enum(timeframes),
  })
  .strict()
  .refine(
    (v) => ADMINISTRATIVE_CITIES.includes(v.city) && districtsForCity(v.city).includes(v.district),
  );
export type Need = z.infer<typeof needInput>;
const id = z.string().uuid();
export const matchAction = z.discriminatedUnion("op", [
  z.object({ op: z.literal("read") }).strict(),
  z.object({ op: z.literal("open"), consent: z.literal(true), need: needInput }).strict(),
  z.object({ op: z.literal("close"), rid: id }).strict(),
  z.object({ op: z.literal("review"), rid: id, lid: id, accept: z.boolean() }).strict(),
  z.object({ op: z.literal("discover"), lid: id }).strict(),
  z.object({ op: z.literal("send"), lid: id, rid: id }).strict(),
  z.object({ op: z.literal("studio"), lid: id }).strict(),
]);
export type Action = z.infer<typeof matchAction>;
export type Home = Pick<
  PublicListing,
  | "id"
  | "transaction_type"
  | "price_twd"
  | "area_ping"
  | "city"
  | "district"
  | "bedrooms"
  | "building_age_years"
  | "has_parking"
  | "title"
  | "living_rooms"
  | "bathrooms"
  | "updated_at"
>;
export function fits(n: Need, h: Home) {
  return (
    h.transaction_type === "sale" &&
    normalizeCity(h.city) === n.city &&
    normalizeDistrict(h.district) === normalizeDistrict(n.district) &&
    Number.isSafeInteger(h.price_twd) &&
    h.price_twd > 0 &&
    h.price_twd <= n.budget * 10000 &&
    (!n.rooms || (h.bedrooms != null && h.bedrooms >= n.rooms)) &&
    (n.age === null ||
      (h.building_age_years != null &&
        h.building_age_years >= 0 &&
        h.building_age_years <= n.age)) &&
    (!n.parking || h.has_parking === true)
  );
}
export function describe(n: Need) {
  return [
    n.city + n.district,
    n.budget.toLocaleString("zh-TW") + " 萬內",
    n.rooms ? n.rooms + " 房以上" : "",
    n.age !== null ? "屋齡 ≤ " + n.age + " 年" : "",
    n.parking ? "需車位" : "",
    n.when,
    n.high ? "偏好高樓層" : "",
    n.light ? "重視採光" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
