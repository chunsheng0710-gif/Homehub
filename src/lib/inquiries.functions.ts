import type { SupabaseClient } from "@supabase/supabase-js";
import { viewingChange } from "@/lib/inquiries";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { inquiryCreate, inquiryRead, inquiryResults, inquiryUpdate } from "@/lib/inquiries";

export const createInquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inquiryCreate.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const rpc: SupabaseClient = context.supabase;
    const result =
      data.viewing && import.meta.env["VITE_VIEWING_WORKFLOW"] === "1"
        ? await rpc.rpc("create_viewing_request", {
            _expected: context.userId,
            _listing: data.listingId,
            _date: data.viewing.day,
            _slot: data.viewing.slot,
            _consent: data.consent,
          })
        : await context.supabase.rpc("create_listing_inquiry", {
            _expected: context.userId,
            _listing: data.listingId,
            _message: data.message,
            _consent: data.consent,
          });
    if (result.error || !result.data) throw new Error("無法送出詢問");
    return { ownerId: context.userId };
  });

export const getInquiries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inquiryRead.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const rpc: SupabaseClient = context.supabase;
    const result = await rpc.rpc(
      import.meta.env["VITE_VIEWING_WORKFLOW"] === "1"
        ? "my_viewing_inquiries"
        : "my_listing_inquiries",
      {
        _expected: context.userId,
        _scope: data.scope,
      },
    );
    if (result.error) throw new Error("無法讀取詢問");
    const response = inquiryResults.parse(result.data);
    assertSessionOwner(context.userId, response.ownerId);
    if (response.scope !== data.scope) throw new Error("詢問範圍不符");
    return response;
  });

export const updateInquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inquiryUpdate.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("update_listing_inquiry", {
      _expected: context.userId,
      _inquiry: data.inquiryId,
      _from: data.from,
      _to: data.to,
    });
    if (result.error || result.data !== true) throw new Error("無法更新詢問");
    return { ownerId: context.userId };
  });

export const changeViewing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => viewingChange.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    if (import.meta.env["VITE_VIEWING_WORKFLOW"] !== "1") throw new Error("預約管理尚未開放");
    const rpc: SupabaseClient = context.supabase;
    const result = await rpc.rpc("change_viewing", {
      _expected: context.userId,
      _inquiry: data.inquiryId,
      _revision: data.revision,
      _action: data.action,
      _date: data.proposal?.day ?? null,
      _slot: data.proposal?.slot ?? null,
    });
    if (result.error || result.data !== true) throw new Error("時段或權限已變更");
    return { ownerId: context.userId };
  });
