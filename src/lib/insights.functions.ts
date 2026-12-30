import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { z } from "zod";
import { metrics, line, overview } from "./insights";
const id = z.string().uuid();
export const readMetrics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ expectedOwner: id, lid: id.nullable() }).strict().parse(v))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const db: SupabaseClient = context.supabase;
    const r = await db.rpc("av54_stats", { lid: data.lid });
    if (r.error) throw new Error("無法確認統計權限");
    const extra = await db.rpc("av55_report", { lid: data.lid });
    const count = z.number().int().nonnegative();
    const funnel = z
      .object({ drafts: count, authorized: count, online: count })
      .strict()
      .safeParse(extra.data);
    const referral = z
      .object({
        id: z.literal(data.lid),
        shared: count,
        inquiries: count,
        reason: z.enum(["sold", "leased"]).nullable(),
      })
      .strict()
      .safeParse(extra.data);
    if (data.lid === null)
      return {
        owner: context.userId,
        overview: overview.parse(r.data),
        funnel: funnel.success ? funnel.data : null,
        referral: null,
        stats: null,
      };
    const stats = metrics.parse(r.data);
    if (stats.id !== data.lid) throw new Error("資料不符");
    return {
      owner: context.userId,
      stats,
      overview: null,
      funnel: null,
      referral: referral.success ? referral.data : null,
    };
  });
export const setContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z.object({ expectedOwner: id, cid: id, handle: line.nullable() }).strict().parse(v),
  )
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const db: SupabaseClient = context.supabase;
    const r = await db.rpc("av54_change_contact", { cid: data.cid, handle: data.handle });
    if (r.error || r.data !== true) throw new Error("名片未公開或權限不足");
    return { owner: context.userId };
  });

export const closeListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        expectedOwner: id,
        lid: id,
        version: z.string().datetime({ offset: true }),
        mode: z.enum(["sale", "rent"]),
      })
      .strict()
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const db: SupabaseClient = context.supabase;
    const r = await db.rpc("av55_close", {
      lid: data.lid,
      version_at: data.version,
      mode: data.mode,
    });
    if (r.error || r.data !== true) throw new Error("請重新確認物件狀態");
    return { ownerId: context.userId };
  });
export const sharedView = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({ expectedOwner: id, lid: id, consent: z.literal(true) })
      .strict()
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const db: SupabaseClient = context.supabase;
    const r = await db.rpc("av55_shared_view", { lid: data.lid });
    if (r.error || r.data !== true) throw new Error("無法記錄分享瀏覽");
    return { ownerId: context.userId };
  });
