import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { aggregateSchema } from "./analytics";
export const getData5Analytics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ expectedOwner: z.string().uuid() }).strict().parse(v))
  .handler(async ({ context, data }) => {
    if (context.userId !== data.expectedOwner || context.claims.aal !== "aal2")
      throw Error("Unauthorized");
    const { data: allowed, error } = await context.supabase.rpc("current_platform_founder");
    if (error || allowed !== true) throw Error("Unauthorized");
    if (
      process.env["ARELVONI_DATA5_ANALYTICS"] !== "1" ||
      (process.env["ARELVONI_DATA5_ANALYTICS_SECRET"]?.length ?? 0) < 32
    )
      return { owner: context.userId, stats: null };
    const db: SupabaseClient = context.supabase;
    const r = await db.rpc("av_data5_report", { _expected: data.expectedOwner });
    if (r.error) return { owner: context.userId, stats: null };
    return { owner: context.userId, stats: aggregateSchema.parse(r.data) };
  });
