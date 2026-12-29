import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { founderOwner, requireFounderSession } from "@/lib/founder";
import { z } from "zod";
export const checkPhotoSystem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => founderOwner.extend({ test: z.boolean() }).strict().parse(v))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const access = await context.supabase.rpc("current_platform_founder");
    if (access.error || access.data !== true) throw new Error("需要創辦人雙重驗證");
    const health = await import("./photo-health.server");
    const status = data.test ? await health.privatePhotoCheck() : "idle";
    return {
      owner: context.userId,
      status,
      events: health.recentFailures(),
      counts: health.photoCounts(),
    };
  });
