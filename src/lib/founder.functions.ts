import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  adminChange,
  founderMemberResults,
  founderMemberSearch,
  founderOperationsResults,
  founderOwner,
  founderOverview,
  listingModerationChange,
  memberStatusChange,
  requireFounderSession,
} from "@/lib/founder";

export const getFounderAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => founderOwner.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("current_platform_founder");
    if (result.error) throw new Error("無法確認創辦人權限");
    return { ownerId: context.userId, allowed: result.data === true };
  });

export const getFounderOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => founderOwner.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const rpc: SupabaseClient = context.supabase;
    const result = await rpc.rpc(
      import.meta.env["VITE_VIEWING_WORKFLOW"] === "1"
        ? "founder_viewing_overview"
        : "platform_founder_overview",
      {
        _expected: context.userId,
      },
    );
    if (result.error) throw new Error("無法讀取創辦人後台");
    const overview = founderOverview.parse(result.data);
    requireFounderSession(context.userId, overview.ownerId, true);
    return overview;
  });

export const changePlatformAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminChange.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("manage_platform_admin", {
      _expected: context.userId,
      _target: data.targetId,
      _grant: data.grant,
      _reason: data.reason,
    });
    if (result.error) throw new Error("管理權限異動失敗");
    return { ownerId: context.userId, changed: result.data === true };
  });

export const searchFounderMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => founderMemberSearch.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("search_founder_members", {
      _expected: context.userId,
      _query: data.query,
    });
    if (result.error) throw new Error("無法搜尋會員");
    const response = founderMemberResults.parse(result.data);
    requireFounderSession(context.userId, response.ownerId, true);
    return response;
  });

export const changeFounderMemberStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => memberStatusChange.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("set_founder_member_status", {
      _expected: context.userId,
      _target: data.targetId,
      _from: data.from,
      _to: data.to,
      _reason: data.reason,
    });
    if (result.error || result.data !== true) throw new Error("會員狀態異動失敗");
    return { ownerId: context.userId, changed: true };
  });

export const searchFounderOperations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => founderMemberSearch.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("search_founder_operations", {
      _expected: context.userId,
      _query: data.query,
    });
    if (result.error) throw new Error("無法查詢營運資料");
    const response = founderOperationsResults.parse(result.data);
    requireFounderSession(context.userId, response.ownerId, true);
    return response;
  });

export const changeFounderListingBlock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => listingModerationChange.parse(input))
  .handler(async ({ context, data }) => {
    requireFounderSession(data.expectedOwner, context.userId, true);
    const result = await context.supabase.rpc("set_founder_listing_block", {
      _expected: context.userId,
      _listing: data.listingId,
      _block: data.block,
      _reason: data.reason,
    });
    if (result.error) throw new Error("物件處分失敗");
    return { ownerId: context.userId, changed: result.data === true };
  });
