import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BillingHQ from "@/components/founder/BillingHQ";

const m = vi.hoisted(() => ({ get: vi.fn(), create: vi.fn(), append: vi.fn(), archive: vi.fn() }));
vi.mock("@/lib/billing.functions", () => ({
  getBillingCatalog: m.get,
  createBillingPlan: m.create,
  appendBillingPrice: m.append,
  archiveBillingPlan: m.archive,
}));
const owner = "90000000-0000-4000-8000-000000000001";
const planId = "90000000-0000-4000-8000-000000000002";
const plan = {
  id: planId,
  name: "CI draft",
  code: "synthetic",
  status: "draft",
  created_at: "2026-01-01T00:00:00Z",
};
let client: QueryClient;
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.get.mockResolvedValue({ ownerId: owner, plans: [plan], prices: [], audit: [] });
  for (const fn of [m.create, m.append, m.archive]) fn.mockResolvedValue({ ownerId: owner });
});
afterEach(() => {
  cleanup();
  client.clear();
});
function view(id = owner) {
  return (
    <QueryClientProvider client={client}>
      <BillingHQ key={id} userId={id} />
    </QueryClientProvider>
  );
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function confirm() {
  fireEvent.click(screen.getByRole("checkbox", { name: /確認方案及異動內容/ }));
}

describe("billing HQ draft interface", () => {
  it("creates a draft only after confirmation and resets confirmation on edits", async () => {
    render(view());
    await screen.findByLabelText("方案代碼");
    fill("方案代碼", "personal");
    fill("方案名稱", "個人房仲");
    fill("收費異動原因", "new draft");
    const button = screen.getByRole("button", { name: "新增草稿" });
    expect(button).toBeDisabled();
    confirm();
    expect(button).toBeEnabled();
    fill("方案名稱", "個人房仲方案");
    expect(button).toBeDisabled();
    confirm();
    fireEvent.click(button);
    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        data: { expectedOwner: owner, code: "personal", name: "個人房仲方案", reason: "new draft" },
      }),
    );
  });

  it("submits a new price version with quota and term", async () => {
    render(view());
    await screen.findByLabelText("選擇方案");
    fill("選擇方案", planId);
    fill("價格（新台幣）", "399");
    fill("刊登額度", "20");
    fill("有效天數", "60");
    fill("生效時間（裝置本地時間）", "2099-01-01T12:00");
    fill("收費異動原因", "new price");
    confirm();
    fireEvent.click(screen.getByRole("button", { name: "新增價格版本" }));
    await waitFor(() =>
      expect(m.append).toHaveBeenCalledWith({
        data: {
          expectedOwner: owner,
          planId,
          price: 399,
          quota: 20,
          days: 60,
          effective: new Date("2099-01-01T12:00").toISOString(),
          reason: "new price",
        },
      }),
    );
  });

  it("shows historical prices and audits and permits archive only with a reason", async () => {
    m.get.mockResolvedValue({
      ownerId: owner,
      plans: [plan],
      prices: [
        {
          id: "v1",
          plan_id: planId,
          version: 1,
          price_twd: 299,
          listing_quota: 15,
          duration_days: 30,
          effective_at: "2099-01-01T00:00:00Z",
        },
        {
          id: "v2",
          plan_id: planId,
          version: 2,
          price_twd: 399,
          listing_quota: 20,
          duration_days: 60,
          effective_at: "2099-02-01T00:00:00Z",
        },
      ],
      audit: [
        {
          id: "a1",
          action: "append_price",
          plan_id: planId,
          actor_id: owner,
          reason: "audit test",
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
    });
    render(view());
    expect(await screen.findByText("V1 · NT$ 299")).toBeInTheDocument();
    expect(screen.getByText("V2 · NT$ 399")).toBeInTheDocument();
    expect(screen.getByText("20 件 · 60 天")).toBeInTheDocument();
    expect(screen.getByText("原因：audit test")).toBeInTheDocument();
    fill("選擇方案", planId);
    confirm();
    expect(screen.getByRole("button", { name: "封存方案" })).toBeDisabled();
    fill("收費異動原因", "archive test");
    confirm();
    fireEvent.click(screen.getByRole("button", { name: "封存方案" }));
    await waitFor(() =>
      expect(m.archive).toHaveBeenCalledWith({
        data: { expectedOwner: owner, planId, reason: "archive test" },
      }),
    );
  });

  it("fails closed for forbidden or mismatched account responses", async () => {
    const result = render(view());
    expect(await screen.findByRole("heading", { name: "CI draft" })).toBeInTheDocument();
    result.rerender(view(planId));
    expect(screen.queryByText("CI draft")).not.toBeInTheDocument();
    expect(await screen.findByText("無法確認收費管理資料")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "新增草稿" })).not.toBeInTheDocument();
    m.get.mockRejectedValue(new Error("forbidden"));
    fireEvent.click(screen.getByRole("button", { name: "重新讀取收費資料" }));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByText("CI draft")).not.toBeInTheDocument();
  });
});
