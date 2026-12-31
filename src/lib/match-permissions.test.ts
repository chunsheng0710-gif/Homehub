import { it, vi, expect } from "vitest";
import { runMatch } from "./buyer-match.functions";
import type { Action } from "./buyer-match";

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware() {
      return this;
    },
    validator() {
      return this;
    },
    handler(fn: unknown) {
      return fn;
    },
  }),
}));
const actor = crypto.randomUUID(),
  lid = crypto.randomUUID();
function request(action: Action, override: Record<string, unknown> = {}, expectedOwner = actor) {
  const data: Record<string, unknown> = {
    profiles: { status: "active" },
    agent_applications: { status: "approved" },
    property_listings: { id: lid, agent_id: actor, status: "published" },
    public_property_listings: { id: lid },
    agent_pro_cards: { opted_in: false, public_name: "private" },
    ...override,
  };
  const supabase = {
    rpc: async () => ({ data: override["role"] ?? true }),
    from: (name: string) => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      async maybeSingle() {
        return { data: data[name] };
      },
    }),
  };
  return (runMatch as unknown as (v: unknown) => Promise<unknown>)({
    context: { userId: actor, supabase },
    data: { expectedOwner, action },
  });
}
it("rejects a stale login, suspended member, unapproved or spoofed agent and hidden listing", async () => {
  for (const action of [
    { op: "studio", lid },
    { op: "discover", lid },
    { op: "send", lid, rid: crypto.randomUUID() },
  ] as const) {
    await expect(request(action, {}, crypto.randomUUID())).rejects.toThrow("登入身分");
    for (const change of [
      { profiles: { status: "suspended" } },
      { role: false },
      { agent_applications: { status: "pending" } },
      { property_listings: { id: lid, status: "published", agent_id: crypto.randomUUID() } },
      { property_listings: { id: lid, status: "draft", agent_id: actor } },
      { public_property_listings: null },
    ]) {
      await expect(request(action, change)).rejects.toThrow(
        /帳號無法使用|需要有效房仲資格|無管理權限|物件未公開/,
      );
    }
  }
});
it("never includes a private card name in Studio", async () => {
  await expect(request({ op: "studio", lid })).rejects.toThrow("廣告署名未確認");
  const home = {
    id: lid,
    updated_at: "2026-01-01T00:00:00Z",
    ad_credit: {
      agency: "合成經紀業",
      branch: "合成分店",
      permit: "許可字第456號",
      broker: "測試員",
      cert: "合成字第123號",
      staff: "測試員",
      kind: "不動產經紀人",
      number: "合成字第123號",
      franchise: false,
    },
  };
  await expect(request({ op: "studio", lid }, { public_property_listings: home })).resolves.toEqual(
    {
      kind: "studio",
      home,
      name: null,
    },
  );
});
