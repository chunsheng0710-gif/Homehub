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
    return { ownerId: context.userId, photos: result.data };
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
    return { ...data, photo };
  })
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const bytes = new Uint8Array(await data.photo.arrayBuffer());
    if (!isCleanJpeg(bytes)) throw new Error("圖片內容驗證失敗");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reserved = await context.supabase.rpc("reserve_listing_photo", {
      _listing: data.listingId,
    });
    if (reserved.error || !reserved.data) throw new Error("無法保留照片名額");
    const row = reserved.data;
    const bucket = supabaseAdmin.storage.from("listing-photos");
    const uploaded = await bucket.upload(row.object_path, bytes, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (uploaded.error) {
      await supabaseAdmin.from("listing_photos").delete().eq("id", row.id).eq("ready", false);
      throw new Error("照片上傳失敗");
    }
    const ready = await supabaseAdmin
      .from("listing_photos")
      .update({ ready: true })
      .eq("id", row.id)
      .eq("ready", false)
      .select("id")
      .single();
    if (ready.error) {
      const removed = await bucket.remove([row.object_path]);
      if (!removed.error)
        await supabaseAdmin.from("listing_photos").delete().eq("id", row.id).eq("ready", false);
      throw new Error("照片確認失敗");
    }
    return { ownerId: context.userId };
  });

export const reorderPhotos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    identity.extend({ ids: z.array(z.string().uuid()).max(20) }).parse(input),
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
    const allowed = await context.supabase.rpc("can_manage_listing_photos", {
      _listing: data.listingId,
    });
    if (allowed.error || !allowed.data) throw new Error("無權刪除照片");
    const listing = await context.supabase
      .from("property_listings")
      .select("status")
      .eq("id", data.listingId)
      .eq("agent_id", context.userId)
      .single();
    if (listing.error || !["draft", "unlisted"].includes(listing.data.status))
      throw new Error("請先下架物件");
    const photo = await context.supabase
      .from("listing_photos")
      .select("*")
      .eq("listing_id", data.listingId)
      .eq("id", data.photoId)
      .single();
    if (photo.error || !photo.data.ready) throw new Error("照片不存在或處理中");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const removed = await supabaseAdmin.storage
      .from("listing-photos")
      .remove([photo.data.object_path]);
    if (removed.error) throw new Error("照片刪除失敗");
    const deleted = await supabaseAdmin
      .from("listing_photos")
      .delete()
      .eq("id", photo.data.id)
      .eq("listing_id", data.listingId);
    if (deleted.error) throw new Error("照片紀錄清理失敗");
    return { ownerId: context.userId };
  });
