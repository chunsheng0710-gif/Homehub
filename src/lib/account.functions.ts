import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { agentApplicationInputSchema } from "@/lib/auth-validation";

export const getMyAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [profileResult, rolesResult, applicationResult] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, display_name, email, status, created_at")
        .eq("id", userId)
        .maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase
        .from("agent_applications")
        .select("status, created_at")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    if (profileResult.error || rolesResult.error || applicationResult.error) {
      throw new Error("暫時無法讀取會員資料，請稍後再試");
    }
    if (!profileResult.data) throw new Error("找不到會員資料，請重新登入");

    return {
      profile: profileResult.data,
      roles: rolesResult.data.map((row) => row.role),
      agentApplication: applicationResult.data,
    };
  });

export const applyForAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => agentApplicationInputSchema.parse(input))
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("status")
      .eq("id", userId)
      .maybeSingle();
    if (profileError || !profile) throw new Error("找不到會員資料，請重新登入");
    if (profile.status !== "active") throw new Error("帳號目前無法提出房仲申請");

    const { data, error } = await supabase
      .from("agent_applications")
      .insert({ user_id: userId })
      .select("status, created_at")
      .single();

    if (!error) return data;
    if (error.code !== "23505") throw new Error("申請未送出，請稍後再試");

    const { data: existing, error: existingError } = await supabase
      .from("agent_applications")
      .select("status, created_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (existingError || !existing) throw new Error("申請未送出，請稍後再試");
    return existing;
  });
