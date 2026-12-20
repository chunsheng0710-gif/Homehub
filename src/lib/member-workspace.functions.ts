import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import {
  favoriteInput,
  joinVisibleReferences,
  removeSearchInput,
  saveSearchInput,
  viewInput,
  workspaceOwner,
} from "@/lib/member-workspace";

export const getMemberWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => workspaceOwner.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    assertSessionOwner(data.expectedOwner, userId);
    const profile = await supabase.from("profiles").select("status").eq("id", userId).single();
    if (profile.error || profile.data.status !== "active") throw new Error("會員資格無效");
    const [favorites, searches, views] = await Promise.all([
      supabase
        .from("member_favorites")
        .select("listing_id,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("member_saved_searches")
        .select("id,label,transaction_type,filters,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("member_recent_views")
        .select("listing_id,viewed_at")
        .eq("user_id", userId)
        .order("viewed_at", { ascending: false })
        .limit(50),
    ]);
    if (favorites.error || searches.error || views.error) throw new Error("無法讀取找房中心");
    const ids = [...new Set([...favorites.data, ...views.data].map((r) => r.listing_id))];
    const visible = ids.length
      ? await supabase
          .from("public_beta_property_listings")
          .select("id,title,transaction_type,price_twd,city,district,area_ping")
          .in("id", ids)
      : { data: [], error: null };
    if (visible.error) throw new Error("無法確認物件公開狀態");
    return {
      ownerId: userId,
      favorites: joinVisibleReferences(favorites.data, visible.data ?? []),
      searches: searches.data,
      views: joinVisibleReferences(views.data, visible.data ?? []),
    };
  });

export const changeMemberFavorite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => favoriteInput.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("set_member_favorite", {
      _expected: context.userId,
      _listing: data.listingId,
      _save: data.save,
    });
    if (result.error) throw new Error("收藏操作失敗，請確認物件狀態及額度");
    return { ownerId: context.userId, saved: result.data };
  });

export const saveMemberSearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => saveSearchInput.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("save_member_search", {
      _expected: context.userId,
      _label: data.label,
      _mode: data.mode,
      _filters: data.filters,
    });
    if (result.error) throw new Error("儲存搜尋失敗");
    return { ownerId: context.userId, id: result.data };
  });

export const recordMemberView = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => viewInput.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("record_member_view", {
      _expected: context.userId,
      _listing: data.listingId,
    });
    if (result.error) throw new Error("無法記錄瀏覽物件");
    return { ownerId: context.userId };
  });

export const removeMemberSearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => removeSearchInput.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase
      .from("member_saved_searches")
      .delete()
      .eq("user_id", context.userId)
      .eq("id", data.searchId);
    if (result.error) throw new Error("無法刪除搜尋");
    return { ownerId: context.userId };
  });

export const clearMemberViews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => workspaceOwner.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase
      .from("member_recent_views")
      .delete()
      .eq("user_id", context.userId);
    if (result.error) throw new Error("無法清除瀏覽紀錄");
    return { ownerId: context.userId };
  });
