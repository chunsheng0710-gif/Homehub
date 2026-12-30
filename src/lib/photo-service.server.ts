import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requirePhotoUploadVerified } from "@/lib/photo-runtime.server";

import { incident } from "./photo-health.server";
const reservation = z.object({
  id: z.string().uuid(),
  object_path: z.string(),
  thumbnail_path: z.string(),
});

// Only authenticated server handlers supply owner. Never use a client-provided id here.
export function photoService(owner: string, listing: string, revision = false) {
  async function call(mime: string | null, finish: string | null) {
    requirePhotoUploadVerified("raster");
    const db: SupabaseClient = supabaseAdmin;
    const { data, error, status } = await db.rpc(
      revision ? "av_edit_photo" : "listing_photo_service_v1",
      {
        _owner: owner,
        _listing: listing,
        _mime: mime,
        _finish: finish,
      },
    );
    if (error)
      throw new Error(
        error.message === "Editable listing required"
          ? "listing"
          : error.code === "42501" || status === 401 || status === 403
            ? "authorization"
            : "database",
      );
    return data;
  }
  async function check() {
    try {
      requirePhotoUploadVerified("raster");
    } catch {
      return incident("runtime");
    }
    if (process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim().startsWith("sb_publishable_"))
      return incident("authorization");
    try {
      return (await call(null, null)) === true ? ("ready" as const) : incident("database");
    } catch (error) {
      return incident(
        error instanceof Error && (error.message === "authorization" || error.message === "listing")
          ? error.message
          : "database",
      );
    }
  }
  return {
    check,
    releaseRevision: async (id: string) => {
      if (!revision || (await call(null, id)) !== true) throw new Error("照片名額清理失敗");
    },
    available: async () => (await check()) === "ready",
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
