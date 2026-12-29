import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requirePhotoUploadVerified } from "@/lib/photo-runtime.server";

const reservation = z.object({
  id: z.string().uuid(),
  object_path: z.string(),
  thumbnail_path: z.string(),
});

// Only authenticated server handlers supply owner. Never use a client-provided id here.
export function photoService(owner: string, listing: string) {
  async function call(mime: string | null, finish: string | null) {
    requirePhotoUploadVerified("raster");
    const db: SupabaseClient = supabaseAdmin;
    const { data, error } = await db.rpc("listing_photo_service_v1", {
      _owner: owner,
      _listing: listing,
      _mime: mime,
      _finish: finish,
    });
    if (error) throw new Error("Photo authorization failed");
    return data;
  }
  return {
    available: async () => {
      try {
        return (await call(null, null)) === true;
      } catch {
        return false;
      }
    },
    reserve: async (mime: string) => {
      const row = reservation.parse(await call(mime, null));
      const base = listing + "/" + row.id;
      const ext = mime === "image/webp" ? ".webp" : ".jpg";
      if (row.object_path !== base + ext || row.thumbnail_path !== base + "-thumb" + ext)
        throw new Error("Invalid reservation");
      return row;
    },
    finish: async (mime: string, id: string) => {
      if ((await call(mime, id)) !== true) throw new Error("Photo confirmation failed");
    },
  };
}
