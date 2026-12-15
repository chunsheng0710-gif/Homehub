import type { QuotaPreview } from "@/lib/subscriptions";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { founderOwner, requireFounderSession } from "@/lib/founder";
import {
  cancelSubscriptionInput,
  createSubscriptionInput,
  subscriptionAudit,
  subscriptionRow,
  verifyPreview,
} from "@/lib/subscriptions";

export const getFounderSubscriptions = createServerFn({ method: "POST" })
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
    const [rows, audit] = await Promise.all([
      context.supabase
        .from("agent_subscriptions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      context.supabase
        .from("subscription_draft_audit")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (rows.error || audit.error) throw new Error("無法讀取訂閱草稿");
    const subscriptions = await Promise.all(
      subscriptionRow
        .array()
        .parse(rows.data)
        .map(async (row) => {
          const result = await context.supabase.rpc("preview_agent_subscription_quota", {
            _expected: context.userId,
            _subscription: row.id,
          });
          if (result.error) throw new Error("額度試算失敗");
          const preview: QuotaPreview = verifyPreview(result.data, context.userId, row.id);
          return { agentId: row.agent_id, ...preview };
        }),
    );
    const check = await context.supabase.rpc("current_platform_founder");
    requireFounderSession(data.expectedOwner, context.userId, !check.error && check.data === true);
    return {
      ownerId: context.userId,
      subscriptions,
      audit: subscriptionAudit.array().parse(audit.data),
    };
  });

export const getOwnSubscriptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => founderOwner.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const active = await context.supabase.rpc("current_member_active");
    if (active.error || active.data !== true) throw new Error("會員權限失效");
    const rows = await context.supabase
      .from("agent_subscriptions")
      .select("*")
      .eq("agent_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (rows.error) throw new Error("無法讀取本人訂閱");
    const subscriptions = await Promise.all(
      subscriptionRow
        .array()
        .parse(rows.data)
        .map(async (row) => {
          if (row.agent_id !== context.userId) throw new Error("訂閱身分不符");
          const result = await context.supabase.rpc("preview_agent_subscription_quota", {
            _expected: context.userId,
            _subscription: row.id,
          });
          if (result.error) throw new Error("額度試算失敗");
          return verifyPreview(result.data, context.userId, row.id);
        }),
    );
    return { ownerId: context.userId, subscriptions };
  });

export const createSubscriptionDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => createSubscriptionInput.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("create_agent_subscription_draft", {
      _expected: context.userId,
      _agent: data.agentId,
      _price: data.priceId,
      _starts: data.starts,
      _reason: data.reason,
    });
    if (result.error || !result.data) throw new Error("訂閱草稿建立失敗");
    return { ownerId: context.userId, id: result.data };
  });

export const cancelSubscriptionDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => cancelSubscriptionInput.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("cancel_agent_subscription_draft", {
      _expected: context.userId,
      _subscription: data.subscriptionId,
      _reason: data.reason,
    });
    if (result.error || result.data !== true) throw new Error("取消草稿失敗");
    return { ownerId: context.userId };
  });
