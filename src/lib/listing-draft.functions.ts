import { normalizeCity, normalizeDistrict } from "@/lib/location";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readDraftInput, saveDraftInput } from "@/lib/listing-draft";
import { assertSessionOwner } from "@/lib/private-cache";
import { requireApprovedAgent } from "@/lib/listing-management";

export const saveDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => saveDraftInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    assertSessionOwner(data.expectedOwner, userId);
    const result = await supabase.rpc("save_listing_draft", {
      _listing_id: data.listingId,
      _fields: {
        ...data.fields,
        city: normalizeCity(data.fields.city),
        district: normalizeDistrict(data.fields.district),
      },
      _exact_address: data.exactAddress,
    });
    if (result.error) {
      (await import("./photo-health.server")).incident("draft");
      throw new Error("草稿儲存失敗，請確認資料與房仲資格");
    }
    return { ownerId: userId, listingId: result.data };
  });

export const readDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => readDraftInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const [role, application] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "agent" }),
      supabase.from("agent_applications").select("status").eq("user_id", userId).maybeSingle(),
    ]);
    requireApprovedAgent(!role.error && role.data === true, application.data?.status ?? null);
    if (application.error) throw new Error("無法確認資格");
    const listing = await supabase
      .from("property_listings")
      .select("*")
      .eq("id", data.listingId)
      .eq("agent_id", userId)
      .in("status", ["draft", "unlisted"])
      .single();
    if (listing.error || !listing.data) throw new Error("無法讀取可編輯物件");
    const address = await supabase
      .from("property_listing_addresses")
      .select("exact_address")
      .eq("listing_id", listing.data.id)
      .maybeSingle();
    if (address.error) throw new Error("無法讀取地址");
    return {
      ownerId: userId,
      listing: listing.data,
      exactAddress: address.data?.exact_address ?? "",
    };
  });
