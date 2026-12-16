import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import {
  founderReportResults,
  ownReportResults,
  reportCreate,
  reportOwner,
  reportQueue,
  reportReview,
} from "@/lib/reports";

export const createReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => reportCreate.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("create_listing_report", {
      _expected: context.userId,
      _listing: data.listingId,
      _subject: data.subject,
      _category: data.category,
      _detail: data.detail,
    });
    if (result.error || !result.data) throw new Error("無法提交檢舉");
    return { ownerId: context.userId };
  });

export const getOwnReports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => reportOwner.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("my_listing_reports", {
      _expected: context.userId,
    });
    if (result.error) throw new Error("無法讀取檢舉");
    const response = ownReportResults.parse(result.data);
    assertSessionOwner(context.userId, response.ownerId);
    return response;
  });

export const getFounderReports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => reportQueue.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("founder_listing_reports", {
      _expected: context.userId,
      _status: data.status,
    });
    if (result.error) throw new Error("無法讀取檢舉後台");
    const response = founderReportResults.parse(result.data);
    assertSessionOwner(context.userId, response.ownerId);
    if (response.reports.some((report) => report.status !== data.status)) {
      throw new Error("檢舉查詢狀態不符");
    }
    return response;
  });

export const reviewReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => reportReview.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("review_listing_report", {
      _expected: context.userId,
      _report: data.reportId,
      _from: data.from,
      _to: data.to,
      _reason: data.reason,
    });
    if (result.error || result.data !== true) throw new Error("無法處理檢舉");
    return { ownerId: context.userId };
  });
