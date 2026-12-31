import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { z } from "zod";
import { planDocumentSchema, planSchema } from "./workspace";

const owner = z.string().uuid(),
  id = z.string().uuid();
const action = z.discriminatedUnion("op", [
  z.object({ op: z.literal("read") }).strict(),
  z.object({ op: z.literal("create"), payload: planSchema }).strict(),
  z
    .object({
      op: z.literal("update"),
      id,
      version: z.number().int().positive(),
      payload: planSchema,
    })
    .strict(),
  z.object({ op: z.literal("delete"), id, version: z.number().int().positive() }).strict(),
]);
export type WorkspaceAction = z.infer<typeof action>;
export const workspaceRequest = z.object({ expectedOwner: owner, action }).strict();
export const buyerWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v) => workspaceRequest.parse(v))
  .handler(async ({ context, data }) => {
    // Double gate: schema is not an applied migration; the main release must opt in explicitly.
    if (process.env["BUYER_WORKSPACE_ENABLED"] !== "1") throw new Error("買房計畫尚未開放");
    assertSessionOwner(data.expectedOwner, context.userId);
    const db: SupabaseClient = context.supabase;
    const profile = await context.supabase
      .from("profiles")
      .select("status")
      .eq("id", context.userId)
      .single();
    if (profile.error || profile.data.status !== "active") throw new Error("會員資格無效");
    const result = await db.rpc("av_my_plans", { _owner: context.userId, _action: data.action });
    if (result.error) throw new Error("無法讀取私人買房計畫");
    return {
      ownerId: context.userId,
      plans: z.array(planDocumentSchema).max(20).parse(result.data),
    };
  });
