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
    if (data.lid === null)
      return { owner: context.userId, overview: overview.parse(r.data), stats: null };
    const stats = metrics.parse(r.data);
    if (stats.id !== data.lid) throw new Error("資料不符");
    return { owner: context.userId, stats, overview: null };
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
