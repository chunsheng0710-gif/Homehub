import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);
const normalizeAddress = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, "");

const rooms = z.number().int().min(0).max(100);
export const draftFields = z
  .object({
    title: text(120),
    transaction_type: z.enum(["sale", "rent"]),
    property_type: z.enum(["apartment", "elevator_building", "townhouse", "walkup", "studio"]),
    city: text(50),
    district: text(50),
    street_label: text(120).refine((s) => !/[0-9０-９]+\s*(號|号|樓|楼|室)/.test(s)),
    price_twd: z.number().int().min(1).max(100000000000),
    area_ping: z.number().positive().max(100000),
    bedrooms: rooms,
    living_rooms: rooms,
    bathrooms: rooms,
    floor: z.number().int().min(-20).max(200).nullable(),
    total_floors: z.number().int().min(1).max(200).nullable(),
    building_age_years: z.number().int().min(0).max(300).nullable(),
    has_parking: z.boolean(),
    description: z.string().trim().max(10000),
    main_area_ping: z.number().min(0).max(100000).nullable().optional(),
    ancillary_area_ping: z.number().min(0).max(100000).nullable().optional(),
    shared_area_ping: z.number().min(0).max(100000).nullable().optional(),
    parking_area_ping: z.number().min(0).max(100000).nullable().optional(),
    management_fee_monthly: z.number().int().min(0).max(1000000).nullable().optional(),
    deposit_months: z.number().min(0).max(2).nullable().optional(),
    minimum_lease_months: z.number().int().min(1).max(120).nullable().optional(),
    pets_allowed: z.boolean().nullable().optional(),
    smoking_allowed: z.boolean().nullable().optional(),
  })
  .strict()
  .refine((v) => v.floor === null || v.total_floors === null || v.floor <= v.total_floors)
  .refine(
    (v) =>
      v.transaction_type === "rent" ||
      (v.deposit_months == null &&
        v.minimum_lease_months == null &&
        v.pets_allowed == null &&
        v.smoking_allowed == null),
  );

export const saveDraftInput = z
  .object({
    listingId: z.string().uuid().nullable(),
    expectedOwner: z.string().uuid(),
    fields: draftFields,
    exactAddress: text(300),
  })
  .strict()
  .refine((v) => {
    const address = normalizeAddress(v.exactAddress);
    return [
      v.fields.title,
      v.fields.city,
      v.fields.district,
      v.fields.street_label,
      v.fields.description,
    ]
      .map(normalizeAddress)
      .every((value) => !/[0-9]+(號|号|室)/.test(value) && !value.includes(address));
  });

export const readDraftInput = z.object({ listingId: z.string().uuid() }).strict();
