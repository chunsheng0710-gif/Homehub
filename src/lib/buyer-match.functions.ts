import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionOwner } from "@/lib/private-cache";
import { requireApprovedAgent } from "@/lib/listing-management";
import { matchAction } from "./buyer-match";
import { board } from "./buyer-match.server";

const columns =
  "id,transaction_type,price_twd,area_ping,city,district,bedrooms,building_age_years,has_parking,title,living_rooms,bathrooms,updated_at" as const;
export const runMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v) =>
    z.object({ expectedOwner: z.string().uuid(), action: matchAction }).strict().parse(v),
  )
  .handler(async ({ context: { supabase: db, userId }, data }) => {
    assertSessionOwner(data.expectedOwner, userId);
    const a = data.action;
    const profile = await db.from("profiles").select("status").eq("id", userId).maybeSingle();
    if (profile.error || profile.data?.status !== "active") throw Error("帳號無法使用");
    async function visible(lid: string) {
      const row = await db
        .from("public_property_listings")
        .select(columns)
        .eq("id", lid)
        .maybeSingle();
      if (row.error || row.data?.id !== lid) throw Error("物件未公開");
      return row.data;
    }
    if (a.op === "discover" || a.op === "send" || a.op === "studio") {
      const [role, application, own] = await Promise.all([
        db.rpc("has_role", { _user_id: userId, _role: "agent" }),
        db.from("agent_applications").select("status").eq("user_id", userId).maybeSingle(),
        db
          .from("property_listings")
          .select("id,agent_id,status")
          .eq("id", a.lid)
          .eq("agent_id", userId)
          .eq("status", "published")
          .maybeSingle(),
      ]);
      requireApprovedAgent(
        !role.error && role.data === true,
        application.error ? null : (application.data?.status ?? null),
      );
      if (
        own.error ||
        own.data?.id !== a.lid ||
        own.data.agent_id !== userId ||
        own.data.status !== "published"
      )
        throw Error("無管理權限");
      const home = await visible(a.lid);
      if (a.op === "studio") {
        const card = await db
          .from("agent_pro_cards")
          .select("public_name,opted_in")
          .eq("owner_id", userId)
          .eq("opted_in", true)
          .maybeSingle();
        return {
          kind: "studio" as const,
          home,
          name: !card.error && card.data?.opted_in ? card.data.public_name : null,
        };
      }
      if (a.op === "send") board.send(userId, home, a.rid);
      return { kind: "agent" as const, requests: board.discover(userId, home) };
    }
    if (a.op === "open") board.open(userId, a.need);
    if (a.op === "close") board.close(userId, a.rid);
    if (a.op === "review") board.review(userId, a.rid, await visible(a.lid), a.accept);
    const request = board.snapshot(userId);
    if (!request || !request.ids.length) return { kind: "buyer" as const, request, offers: [] };
    const rows = await db.from("public_property_listings").select(columns).in("id", request.ids);
    if (rows.error) throw Error("無法確認最新上架狀態");
    return { kind: "buyer" as const, request, offers: board.read(userId, request.id, rows.data) };
  });
