import { z } from "zod";
import { safeListingCopy } from "./listing-draft";
const id = z.string().uuid();
const price = z.number().int().positive().max(100000000000);
const content = z
  .object({
    title: z.string().min(1).max(120),
    description: z.string().max(10000),
    price,
    photos: z
      .array(id)
      .max(30)
      .refine((a) => new Set(a).size === a.length),
  })
  .strict();
export const revisionInput = z
  .object({
    expectedOwner: id,
    lid: id,
    token: id.nullable(),
    action: z.enum(["read", "save", "restore", "reset", "apply"]),
    payload: content.nullable(),
    rights: z.boolean(),
    adDeclaration: z.literal("mandate-signed-ad-v2").optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.action === "read" || !!v.token) &&
      (v.action !== "apply" || (v.rights && v.adDeclaration === "mandate-signed-ad-v2")) &&
      (!["save", "apply"].includes(v.action) ||
        (!!v.payload?.title.trim() &&
          safeListingCopy(v.payload.title) &&
          safeListingCopy(v.payload.description))),
  );
export const revisionState = z.object({
  token: id,
  mode: z.enum(["sale", "rent"]),
  live: content,
  draft: content.nullable(),
  canRestore: z.boolean(),
  cleanup: z.array(id),
  pool: z.array(z.object({ id, mime: z.enum(["image/jpeg", "image/webp"]), live: z.boolean() })),
  history: z.array(
    z.object({
      at: z.string(),
      old: price,
      price,
      titleChanged: z.boolean(),
      photosChanged: z.boolean(),
      copyChanged: z.boolean(),
    }),
  ),
});
export type RevisionState = z.infer<typeof revisionState>;
export type Revision = z.infer<typeof content>;
export type RevisionAction = z.infer<typeof revisionInput>["action"];
export function sameRevision(a: Revision, b: Revision) {
  return (
    a.price === b.price &&
    a.title === b.title &&
    a.description === b.description &&
    a.photos.length === b.photos.length &&
    a.photos.every((v, i) => v === b.photos[i])
  );
}
