import { describe, expect, it, vi } from "vitest";
import { getWorkbenchReviews } from "./workbench.functions";

// Exercise the handler and schema without a hosted Supabase session. The real
// middleware and database RLS are separately covered by the existing security CI.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({
      inputValidator: (parse: (input: unknown) => unknown) => ({
        handler:
          (handle: (args: { context: unknown; data: unknown }) => unknown) =>
          (args: { context: unknown; data: unknown }) =>
            handle({ ...args, data: parse(args.data) }),
      }),
    }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const listing = "20000000-0000-4000-8000-000000000001";
const run = getWorkbenchReviews as unknown as (args: {
  data: unknown;
  context: unknown;
}) => Promise<unknown>;
function mock({ agent = true, active = true, approved = true, owns = true } = {}) {
  const rpc = vi.fn(async (name: string) => {
    if (name === "has_role") return { data: agent, error: null };
    if (name === "current_member_active") return { data: active, error: null };
    if (name === "av_ad_case")
      return {
        data: {
          version: "v",
          current: true,
          valid: false,
          decision: null,
          fields: { mandateEnd: "2027-01-01", signature: "NEVER_RETURN" },
        },
        error: null,
      };
    throw new Error("unexpected RPC");
  });
  const inIds = vi.fn(async () => ({ data: owns ? [{ id: listing }] : [], error: null }));
  const eq = vi.fn((field: string, value: string) => {
    expect(value).toBe(owner);
    return field === "agent_id"
      ? { in: inIds }
      : {
          maybeSingle: async () => ({
            data: { status: approved ? "approved" : "pending" },
            error: null,
          }),
        };
  });
  const from = vi.fn(() => ({ select: () => ({ eq }) }));
  return { userId: owner, supabase: { rpc, from }, inIds };
}
describe("workbench review boundary", () => {
  it("rejects mismatched sessions, pending, non-agent, inactive and foreign inventory", async () => {
    const mismatch = mock();
    await expect(
      run({ context: mismatch, data: { expectedOwner: other, ids: [listing] } }),
    ).rejects.toThrow();
    expect(mismatch.supabase.rpc).not.toHaveBeenCalled();
    for (const config of [
      { agent: false },
      { active: false },
      { approved: false },
      { owns: false },
    ]) {
      const context = mock(config);
      await expect(
        run({ context, data: { expectedOwner: owner, ids: [listing] } }),
      ).rejects.toThrow();
      expect(context.supabase.rpc.mock.calls.map(([name]) => name)).not.toContain("av_ad_case");
    }
  });
  it("uses existing read RPC and excludes private evidence fields", async () => {
    const context = mock();
    const result = await run({ context, data: { expectedOwner: owner, ids: [listing] } });
    expect(result).toEqual({
      ownerId: owner,
      reviews: [{ id: listing, valid: false, state: "pending", mandateEnd: "2027-01-01" }],
    });
    expect(context.supabase.rpc).toHaveBeenCalledWith("av_ad_case", {
      _lid: listing,
      _op: "read",
      _data: {},
    });
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
  });
  it("rejects duplicate IDs, oversized input and unknown fields", () => {
    for (const data of [
      { expectedOwner: owner, ids: [listing, listing] },
      {
        expectedOwner: owner,
        ids: Array.from(
          { length: 21 },
          (_, i) => `20000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        ),
      },
      { expectedOwner: owner, ids: [listing], op: "approve" },
    ]) {
      const context = mock();
      expect(() => run({ context, data })).toThrow();
      expect(context.supabase.rpc).not.toHaveBeenCalled();
    }
  });
});
