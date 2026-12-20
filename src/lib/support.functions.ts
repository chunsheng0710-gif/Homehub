import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { supportCreate, supportRead, supportResolve } from "@/lib/support";

export const readSupport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => supportRead.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    if (data.founder) {
      const access = await context.supabase.rpc("current_platform_founder");
      if (access.error || access.data !== true) throw new Error("Founder MFA required");
    }
    let query = context.supabase
      .from("support_tickets")
      .select("id,user_id,category,listing_id,message,status,response,created_at,updated_at");
    if (data.founder) query = query.in("status", ["open", "in_review"]);
    else query = query.eq("user_id", context.userId);
    const result = await query.order("created_at", { ascending: false }).limit(50);
    if (result.error) throw new Error("無法讀取案件");
    return { ownerId: context.userId, tickets: result.data };
  });

export const createSupport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => supportCreate.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("create_beta_support_ticket", {
      _expected: context.userId,
      _category: data.category,
      _listing: data.listingId,
      _message: data.message,
    });
    if (result.error || !result.data) throw new Error("無法送出案件");
    return { ownerId: context.userId, id: result.data };
  });

export const resolveSupport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => supportResolve.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("resolve_beta_support_ticket", {
      _expected: context.userId,
      _ticket: data.ticketId,
      _from: data.from,
      _to: data.to,
      _response: data.response,
    });
    if (result.error || result.data !== true) throw new Error("無法更新案件");
    return { ownerId: context.userId };
  });
