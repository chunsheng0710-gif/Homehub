import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { requireApprovedAgent } from "@/lib/listing-management";
import { cardInput, clientAction, workspaceInput } from "@/lib/agent-pro";

export const getAgentProWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => workspaceInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    assertSessionOwner(data.expectedOwner, userId);
    const [role, application] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "agent" }),
      supabase.from("agent_applications").select("status").eq("user_id", userId).maybeSingle(),
    ]);
    requireApprovedAgent(!role.error && role.data === true, application.data?.status ?? null);
    if (application.error) throw new Error("無法確認房仲資格");
    const [card, clients] = await Promise.all([
      supabase.from("agent_pro_cards").select("*").eq("owner_id", userId).maybeSingle(),
      supabase
        .from("agent_pro_clients")
        .select("*", { count: "exact" })
        .eq("owner_id", userId)
        .order("follow_up_on", { ascending: true, nullsFirst: false })
        .order("id")
        .range(data.page * 20, data.page * 20 + 19),
    ]);
    if (card.error || clients.error || clients.count === null)
      throw new Error("無法讀取 Agent Pro 資料");
    return { ownerId: userId, card: card.data, clients: clients.data, total: clients.count };
  });

export const saveAgentProCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => cardInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    assertSessionOwner(data.expectedOwner, userId);
    const existing = await supabase
      .from("agent_pro_cards")
      .select("card_id")
      .eq("owner_id", userId)
      .maybeSingle();
    if (existing.error) throw new Error("無法確認名片");
    const result = existing.data
      ? await supabase
          .from("agent_pro_cards")
          .update(data.fields)
          .eq("owner_id", userId)
          .select("card_id")
          .single()
      : await supabase.from("agent_pro_cards").insert(data.fields).select("card_id").single();
    if (result.error || !result.data) throw new Error("名片未儲存");
    return { ownerId: userId, cardId: result.data.card_id };
  });

export const changeAgentProClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => clientAction.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    assertSessionOwner(data.expectedOwner, userId);
    const result =
      data.action === "create"
        ? await supabase
            .from("agent_pro_clients")
            .insert({ ...data.fields, consent_confirmed: true })
            .select("id")
            .single()
        : data.action === "update"
          ? await supabase
              .from("agent_pro_clients")
              .update(data.fields)
              .eq("owner_id", userId)
              .eq("id", data.id)
              .select("id")
              .single()
          : await supabase
              .from("agent_pro_clients")
              .delete()
              .eq("owner_id", userId)
              .eq("id", data.id)
              .select("id")
              .single();
    if (result.error || !result.data) throw new Error("客戶資料操作失敗");
    return { ownerId: userId, id: result.data.id };
  });

const qualificationInput = z
  .object({
    expectedOwner: z.string().uuid(),
    targetId: z.string().uuid(),
    validUntil: z.iso.datetime().nullable(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const setAgentProQualification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => qualificationInput.parse(input))
  .handler(async ({ context, data }) => {
    assertSessionOwner(data.expectedOwner, context.userId);
    const result = await context.supabase.rpc("set_agent_pro_qualification", {
      _expected: context.userId,
      _target: data.targetId,
      _valid_until: data.validUntil,
      _reason: data.reason,
    });
    if (result.error || result.data !== true) throw new Error("資格核驗未儲存");
    return { ownerId: context.userId };
  });
