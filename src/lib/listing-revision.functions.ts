import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { z } from "zod";
import { revisionInput, revisionState } from "./listing-revision";
export const reviseListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => revisionInput.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const db: SupabaseClient = context.supabase;
    const result = await db.rpc("av_edit_listing", {
      _owner: context.userId,
      _lid: data.lid,
      _action: data.action,
      _token: data.token,
      _payload: data.payload,
      _rights: data.action === "apply" && data.rights ? "listing-rights-v1" : null,
    });
    if (result.error)
      return { error: result.error.code === "40001" ? "conflict" : "unavailable", state: null };
    return { error: null, state: revisionState.parse(result.data) };
  });
// Check the owner and exact photo membership before reading one thumbnail. No signed URLs.
export const revisionThumb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({ expectedOwner: z.string().uuid(), lid: z.string().uuid(), id: z.string().uuid() })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const db: SupabaseClient = context.supabase;
    const result = await db.rpc("av_edit_listing", {
      _owner: context.userId,
      _lid: data.lid,
      _action: "read",
      _token: null,
      _payload: null,
      _rights: null,
    });
    if (result.error) throw new Error("無法確認權限");
    const photo = revisionState.parse(result.data).pool.find((p) => p.id === data.id);
    if (!photo) throw new Error("照片不存在");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.storage
      .from("listing-photos")
      .download(
        data.lid + "/" + photo.id + "-thumb" + (photo.mime === "image/jpeg" ? ".jpg" : ".webp"),
      );
    if (r.error || !r.data || r.data.size > 3145728) throw new Error("無法取得縮圖");
    return new Uint8Array(await r.data.arrayBuffer());
  });

export const deleteSpare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        expectedOwner: z.string().uuid(),
        lid: z.string().uuid(),
        token: z.string().uuid(),
        id: z.string().uuid(),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const { photoService } = await import("./photo-service.server");
    const service = photoService(context.userId, data.lid, true);
    if (!(await service.available())) throw new Error("照片服務未開放");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: SupabaseClient = supabaseAdmin;
    const r = await db.rpc("av_retire_spare", {
      _owner: context.userId,
      _lid: data.lid,
      _token: data.token,
      _photo: data.id,
    });
    if (r.error || !["image/jpeg", "image/webp"].includes(r.data))
      throw new Error("照片仍在使用或版本已更新");
    const base = data.lid + "/" + data.id;
    const ext = r.data === "image/jpeg" ? ".jpg" : ".webp";
    const result = await supabaseAdmin.storage
      .from("listing-photos")
      .remove([base + ext, base + "-thumb" + ext]);
    if (result.error) throw new Error("照片清理中斷");
    await service.releaseRevision(data.id);
    return true;
  });
