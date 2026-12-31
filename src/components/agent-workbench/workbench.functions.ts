import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { requireApprovedAgent } from "@/lib/listing-management";
import { reviewSummary } from "./model";

// Only reuses the existing owner-scoped review read operation. Never reads private
// evidence tables directly or returns credential, signature, contract or address data.
export const getWorkbenchReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        expectedOwner: z.string().uuid(),
        ids: z
          .array(z.string().uuid())
          .max(20)
          .refine((ids) => new Set(ids).size === ids.length),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { userId, supabase } = context;
    assertSessionOwner(data.expectedOwner, userId);
    const [role, application, active] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "agent" }),
      supabase.from("agent_applications").select("status").eq("user_id", userId).maybeSingle(),
      supabase.rpc("current_member_active", {}),
    ]);
    requireApprovedAgent(
      !role.error && role.data === true && !active.error && active.data === true,
      application.data?.status ?? null,
    );
    if (application.error) throw new Error("無法確認房仲資格");
    if (!data.ids.length) return { ownerId: userId, reviews: [] };
    const owned = await supabase
      .from("property_listings")
      .select("id")
      .eq("agent_id", userId)
      .in("id", data.ids);
    if (owned.error || owned.data.length !== data.ids.length) throw new Error("物件範圍不符");
    const db: SupabaseClient = supabase;
    const reviews = [];
    // Keep concurrency bounded because the existing read RPC holds a row lock.
    for (let start = 0; start < data.ids.length; start += 4) {
      const batch = await Promise.all(
        data.ids.slice(start, start + 4).map(async (id) => {
          const result = await db.rpc("av_ad_case", { _lid: id, _op: "read", _data: {} });
          return reviewSummary(id, result.error ? null : result.data);
        }),
      );
      reviews.push(...batch);
    }
    return { ownerId: userId, reviews };
  });
