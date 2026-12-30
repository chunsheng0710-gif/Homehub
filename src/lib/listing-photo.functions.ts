import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isCleanJpeg, MAX_PHOTO_BYTES } from "@/lib/listing-photo";
import { assertSessionOwner } from "@/lib/private-cache";

const identity = z
  .object({ listingId: z.string().uuid(), expectedOwner: z.string().uuid() })
  .strict();

export const getPhotos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => identity.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const allowed = await context.supabase.rpc("can_manage_listing_photos", {
      _listing: data.listingId,
    });
    if (allowed.error || !allowed.data) throw new Error("無權存取照片");
    const result = await context.supabase
      .from("listing_photos")
      .select("*")
      .eq("listing_id", data.listingId)
      .order("position");
    if (result.error) throw new Error("無法讀取照片");
    const { photoService } = await import("@/lib/photo-service.server");
    const gate = await photoService(context.userId, data.listingId).check();
    return { ownerId: context.userId, photos: result.data, gate, canUpload: gate === "ready" };
  });

// Candidate transport remains fail-closed until the existing release gate is approved.
export const convertListingHeif = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("Invalid HEIF request");
    const data = identity.parse({
      listingId: input.get("listingId"),
      expectedOwner: input.get("expectedOwner"),
    });
    const photo = input.get("photo");
    if (!(photo instanceof Blob) || photo.size < 12 || photo.size > 16 * 1024 * 1024)
      throw new Error("Invalid HEIF size");
    return { ...data, photo };
  })
  .handler(async ({ context, data }) => {
    const { requireHeifAccess, checkHeifOwnership } = await import("@/lib/heif-access.server");
    const canManage = () =>
      context.supabase.rpc("can_manage_listing_photos", { _listing: data.listingId });
    await requireHeifAccess(data.expectedOwner, context.userId, canManage);
    const python = process.env["HOMEHUB_HEIF_PYTHON"];
    const script = process.env["HOMEHUB_HEIF_SCRIPT"];
    if (!python || !script) throw new Error("HEIF decoder unavailable");
    const { decodeHeicVariants } = await import("@/lib/photo-heic-candidate.server");
    const result = await decodeHeicVariants(
      python,
      script,
      new Uint8Array(await data.photo.arrayBuffer()),
      true,
    );
    await checkHeifOwnership(data.expectedOwner, context.userId, canManage);
    if (result.format !== "image/jpeg" || !isCleanJpeg(result.main))
      throw new Error("Invalid HEIF output");
    return { ownerId: context.userId, jpeg: Buffer.from(result.main).toString("base64") };
  });

export const uploadPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("Invalid upload");
    const data = identity.parse({
      listingId: input.get("listingId"),
      expectedOwner: input.get("expectedOwner"),
    });
    const photo = input.get("photo");
    if (!(photo instanceof Blob) || photo.size > MAX_PHOTO_BYTES || photo.type !== "image/jpeg")
      throw new Error("Invalid photo");
    return { ...data, photo, revision: input.get("revision") === "private" };
  })
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const { photoService } = await import("@/lib/photo-service.server");
    const service = photoService(context.userId, data.listingId, data.revision);
    const allowed = await context.supabase.rpc("can_manage_listing_photos", {
      _listing: data.listingId,
    });
    if (allowed.error || allowed.data !== true || !(await service.available()))
      throw new Error("上傳未開放");
    const { uploadFinished } = await import("./photo-health.server");
    let completed = false;
    try {
      const bytes = new Uint8Array(await data.photo.arrayBuffer());
      if (!isCleanJpeg(bytes)) throw new Error("圖片內容驗證失敗");
      const { requirePhotoBinding } = await import("@/lib/photo-runtime.server");
      const { transformVariants } = await import("@/lib/photo-decoder.server");
      const variants = await transformVariants(requirePhotoBinding(), bytes).catch(
        async (error) => {
          const { recordProcessingFailure } = await import("./photo-health.server");
          return { problem: recordProcessingFailure(error) };
        },
      );
      if ("problem" in variants) return { ownerId: context.userId, problem: variants.problem };
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const photo = await service.reserve(variants.format);
      const paths: [string, string] = [photo.object_path, photo.thumbnail_path];
      const bucket = supabaseAdmin.storage.from("listing-photos");
      const { storeVariants } = await import("@/lib/photo-storage.server");
      await storeVariants(
        {
          put: async (path, contents, format) => {
            const result = await bucket.upload(path, contents, {
              contentType: format,
              upsert: false,
            });
            if (result.error) throw new Error("照片上傳失敗");
          },
          remove: async (names) => {
            const result = await bucket.remove(names);
            if (result.error) throw new Error("照片清理失敗");
          },
          finish: () => service.finish(variants.format, photo.id),
          release: async () => {
            if (data.revision) return service.releaseRevision(photo.id);
            const result = await supabaseAdmin
              .from("listing_photos")
              .delete()
              .eq("id", photo.id)
              .eq("ready", false);
            if (result.error) throw new Error("照片名額清理失敗");
          },
        },
        paths,
        variants.main,
        variants.thumbnail,
        variants.format,
      ).catch(async (error) => {
        (await import("./photo-health.server")).incident("upload");
        throw error;
      });
      completed = true;
      return { ownerId: context.userId, problem: null, photoId: photo.id };
    } finally {
      uploadFinished(completed);
    }
  });

export const reorderPhotos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    identity.extend({ ids: z.array(z.string().uuid()).max(30) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("reorder_listing_photos", {
      _listing: data.listingId,
      _ids: data.ids,
    });
    if (result.error) throw new Error("照片排序失敗");
    return { ownerId: context.userId };
  });

export const deletePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => identity.extend({ photoId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reserved = await context.supabase.rpc("begin_listing_photo_delete", {
      _listing: data.listingId,
      _photo: data.photoId,
    });
    if (reserved.error || !reserved.data) throw new Error("無權刪除照片");
    const photo = reserved.data;
    const paths = [photo.object_path, photo.thumbnail_path].filter(
      (path): path is string => path !== null,
    );
    const { removeVariants } = await import("@/lib/photo-storage.server");
    await removeVariants(
      {
        remove: async (names) => {
          const result = await supabaseAdmin.storage.from("listing-photos").remove(names);
          if (result.error) throw new Error("照片刪除失敗");
        },
        release: async () => {
          const result = await supabaseAdmin
            .from("listing_photos")
            .delete()
            .eq("id", photo.id)
            .eq("listing_id", data.listingId)
            .eq("ready", false);
          if (result.error) throw new Error("照片紀錄清理失敗");
        },
      },
      paths,
    );
    return { ownerId: context.userId };
  });
