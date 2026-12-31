import { photoTotals, publicationError } from "./publication-check";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  dashboardInput,
  listingAllowance,
  publicationInput,
  requireApprovedAgent,
} from "@/lib/listing-management";
import { assertSessionOwner } from "@/lib/private-cache";

export const getListingDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => dashboardInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const [role, application] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "agent" }),
      supabase.from("agent_applications").select("status").eq("user_id", userId).maybeSingle(),
    ]);
    requireApprovedAgent(!role.error && role.data === true, application.data?.status ?? null);
    if (application.error) throw new Error("無法確認資格");
    const count = (status: "draft" | "published" | "unlisted") =>
      supabase
        .from("property_listings")
        .select("id", { count: "exact", head: true })
        .eq("agent_id", userId)
        .eq("status", status);
    let list = supabase
      .from("property_listings")
      .select(
        "id, title, status, transaction_type, price_twd, area_ping, updated_at, floor, total_floors, building_age_years",
      )
      .eq("agent_id", userId);
    if (data.status !== "all") list = list.eq("status", data.status);
    const [draft, published, unlisted, benefit, rows] = await Promise.all([
      count("draft"),
      count("published"),
      count("unlisted"),
      supabase.from("founding_agent_benefits").select("*").eq("user_id", userId).maybeSingle(),
      list
        .order("updated_at", { ascending: false })
        .order("id")
        .range(data.page * 20, data.page * 20 + 19),
    ]);
    if (draft.error || published.error || unlisted.error || benefit.error || rows.error)
      throw new Error("無法讀取物件資料");
    // Query only identifiers from this owner's current page. Never send storage paths.
    const ids = rows.data.map((r) => r.id);
    const publishedIds = rows.data.filter((r) => r.status === "published").map((r) => r.id);
    const [photos, visible] = await Promise.all([
      ids.length
        ? supabase
            .from("listing_photos")
            .select("listing_id,ready", { count: "exact" })
            .in("listing_id", ids)
            .eq("ready", true)
            .limit(600)
        : null,
      publishedIds.length
        ? supabase
            .from("public_property_listings")
            .select("id", { count: "exact" })
            .in("id", publishedIds)
        : null,
    ]);
    const totals = photoTotals(
      ids,
      photos && !photos.error && photos.count === photos.data?.length ? photos.data : null,
    );
    const publicIds =
      visible && !visible.error && visible.count === visible.data?.length
        ? new Set(visible.data.map((v) => v.id))
        : null;
    const counts = {
      draft: draft.count ?? 0,
      published: published.count ?? 0,
      unlisted: unlisted.count ?? 0,
    };
    return {
      ownerId: userId,
      counts,
      benefit: benefit.data,
      allowance: listingAllowance(benefit.data, counts.published, Date.now()),
      rows: rows.data.map((row) => ({
        ...row,
        photoCount: totals?.get(row.id) ?? null,
        visible: publicIds?.has(row.id) ?? null,
      })),
    };
  });

export const changeListingPublication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => publicationInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    assertSessionOwner(data.expectedOwner, userId);
    const [role, application] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "agent" }),
      supabase.from("agent_applications").select("status").eq("user_id", userId).maybeSingle(),
    ]);
    requireApprovedAgent(!role.error && role.data === true, application.data?.status ?? null);
    if (application.error) throw new Error("無法確認資格");
    const rpc: SupabaseClient = supabase;
    const result = data.publish
      ? await rpc.rpc("publish_authorized_listing", {
          _expected: userId,
          _listing_id: data.listingId,
          _version: data.version,
          _rights: data.rights,
        })
      : await supabase.rpc("set_listing_publication", {
          _listing_id: data.listingId,
          _publish: data.publish,
        });
    if (result.error || (data.publish && result.data !== true)) {
      (await import("./photo-health.server")).incident("publish");
      if (data.publish)
        return { ownerId: userId, issue: publicationError(result.error?.message ?? "") };
      throw new Error("操作失敗，請確認刊登額度、地址及物件狀態");
    }
    return { ownerId: userId, success: true };
  });
