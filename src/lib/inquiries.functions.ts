import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { inquiryCreate, inquiryRead, inquiryResults, inquiryUpdate } from "@/lib/inquiries";

export const createInquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inquiryCreate.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("create_listing_inquiry", {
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
    const result = await context.supabase.rpc("my_listing_inquiries", {
      _expected: context.userId,
      _scope: data.scope,
    });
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
