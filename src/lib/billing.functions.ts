import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { founderOwner, requireFounderSession } from "@/lib/founder";
import {
  appendPriceInput,
  archivePlanInput,
  auditRow,
  createPlanInput,
  planRow,
  priceRow,
} from "@/lib/billing";

export const getBillingCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => founderOwner.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const access = await context.supabase.rpc("current_platform_founder");
    requireFounderSession(
      data.expectedOwner,
      context.userId,
      !access.error && access.data === true,
    );
    const [plans, prices, audit] = await Promise.all([
      context.supabase.from("listing_plans").select("*").order("created_at").limit(100),
      context.supabase
        .from("listing_plan_prices")
        .select("*")
        .order("effective_at", { ascending: false })
        .limit(500),
      context.supabase
        .from("billing_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (plans.error || prices.error || audit.error) throw new Error("無法讀取收費草稿");
    const check = await context.supabase.rpc("current_platform_founder");
    requireFounderSession(data.expectedOwner, context.userId, !check.error && check.data === true);
    return {
      ownerId: context.userId,
      plans: planRow.array().parse(plans.data),
      prices: priceRow.array().parse(prices.data),
      audit: auditRow.array().parse(audit.data),
    };
  });

export const createBillingPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => createPlanInput.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("create_listing_plan", {
      _expected: context.userId,
      _code: data.code,
      _name: data.name,
      _reason: data.reason,
    });
    if (result.error || !result.data) throw new Error("方案建立失敗");
    return { ownerId: context.userId, id: result.data };
  });

export const appendBillingPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => appendPriceInput.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("append_listing_plan_price", {
      _expected: context.userId,
      _plan: data.planId,
      _price: data.price,
      _quota: data.quota,
      _days: data.days,
      _effective: data.effective,
      _reason: data.reason,
    });
    if (result.error || !result.data) throw new Error("價格版本新增失敗");
    return { ownerId: context.userId, id: result.data };
  });

export const archiveBillingPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => archivePlanInput.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("archive_listing_plan", {
      _expected: context.userId,
      _plan: data.planId,
      _reason: data.reason,
    });
    if (result.error || result.data !== true) throw new Error("方案封存失敗");
    return { ownerId: context.userId };
  });
