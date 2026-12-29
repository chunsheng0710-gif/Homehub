import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { qualificationSchema, registryReview } from "@/lib/agent-validation";

export const getAgentProgress = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [application, benefit] = await Promise.all([
      supabase.from("agent_applications").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("founding_agent_benefits").select("*").eq("user_id", userId).maybeSingle(),
    ]);
    if (application.error || benefit.error) throw new Error("無法讀取申請資料");
    const reviews = application.data
      ? await supabase
          .from("agent_application_reviews")
          .select("id, from_status, to_status, note, created_at")
          .eq("application_id", application.data.id)
          .order("created_at", { ascending: false })
      : { data: [], error: null };
    if (reviews.error) throw new Error("無法讀取審核紀錄");
    return {
      ownerId: userId,
      application: application.data,
      benefit: benefit.data,
      reviews: reviews.data ?? [],
    };
  });

export const submitQualification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => qualificationSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const profile = await supabase.from("profiles").select("status").eq("id", userId).single();
    if (profile.error || profile.data.status !== "active") throw new Error("帳號無法申請");
    const existing = await supabase
      .from("agent_applications")
      .select("status")
      .eq("user_id", userId)
      .maybeSingle();
    if (existing.error) throw new Error("無法讀取申請");
    if (!existing.data) {
      const result = await supabase.from("agent_applications").insert({
        ...data,
        company_tax_id: data.company_tax_id || null,
        brokerage_license_number: data.brokerage_license_number || null,
        user_id: userId,
      });
      if (result.error) throw new Error("申請未送出，請重新整理後再試");
    } else {
      if (!["needs_revision", "rejected"].includes(existing.data.status))
        throw new Error("目前狀態不可重新送審");
      const result = await supabase.rpc("resubmit_agent_application_v2", {
        _company_tax_id: data.company_tax_id,
        _brokerage_name: data.brokerage_name,
        _branch_name: data.branch_name,
        _brokerage_license_number: data.brokerage_license_number,
        _credential_type: data.credential_type,
        _credential_number: data.credential_number,
        _contact_email: data.contact_email,
        _contact_phone: data.contact_phone,
      });
      if (result.error) throw new Error("補件未送出，請確認資料及申請狀態");
    }
    return { success: true };
  });

export const getAdminReviewQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const admin = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (admin.error) throw new Error("無法確認審核權限");
    if (!admin.data) {
      const founder = await supabase.rpc("current_platform_founder");
      if (founder.error || founder.data !== true) throw new Error("需要管理員或創辦人 MFA 權限");
    }
    const [applications, benefits, reviews] = await Promise.all([
      supabase
        .from("agent_applications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("founding_agent_benefits").select("*").order("founding_slot"),
      supabase
        .from("agent_application_reviews")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (applications.error || benefits.error || reviews.error) throw new Error("無法讀取審核資料");
    return {
      ownerId: userId,
      applications: applications.data,
      benefits: benefits.data,
      reviews: reviews.data,
    };
  });

export const reviewQualification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => registryReview.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const admin = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (admin.error) throw new Error("無法確認審核權限");
    if (!admin.data) {
      const founder = await supabase.rpc("current_platform_founder");
      if (founder.error || founder.data !== true) throw new Error("需要管理員或創辦人 MFA 權限");
    }
    const result = await supabase.rpc("review_agent_checked", {
      _id: data.applicationId,
      _version: data.version,
      _decision: data.status,
      _note: data.note,
      _business: data.business,
      _permit: data.permit,
      _credential: data.credential,
      _employment: data.employment,
      _license: data.license,
      _until: data.until || null,
      _evidence: data.evidence,
    });
    if (result.error) throw new Error("審核失敗，請確認資格資料與目前狀態");
    return { success: true };
  });
