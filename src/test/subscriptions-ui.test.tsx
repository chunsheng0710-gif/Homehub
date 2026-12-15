import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SubscriptionHQ from "@/components/founder/SubscriptionHQ";
import { OwnSubscriptions } from "@/components/agent/OwnSubscriptions";

const m = vi.hoisted(() => ({
  founder: vi.fn(),
  own: vi.fn(),
  catalog: vi.fn(),
  create: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/lib/subscriptions.functions", () => ({
  getFounderSubscriptions: m.founder,
  getOwnSubscriptions: m.own,
  createSubscriptionDraft: m.create,
  cancelSubscriptionDraft: m.cancel,
}));
vi.mock("@/lib/billing.functions", () => ({ getBillingCatalog: m.catalog }));
const owner = "91000000-0000-4000-8000-000000000001";
const agent = "91000000-0000-4000-8000-000000000002";
const id = "91000000-0000-4000-8000-000000000003";
const planId = "91000000-0000-4000-8000-000000000004";
const priceId = "91000000-0000-4000-8000-000000000005";
const row = {
  ownerId: owner,
  subscriptionId: id,
  status: "draft",
  priceTwd: 399,
  priceVersion: 2,
  durationDays: 60,
  startsAt: "2099-03-01T00:00:00Z",
  endsAt: "2099-04-30T00:00:00Z",
  publishedCount: 12,
  draftQuota: 50,
  draftRemaining: 38,
  actualQuota: 15,
  actualRemaining: 3,
  grantsEntitlement: false,
};
let client: QueryClient;
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.founder.mockResolvedValue({
    ownerId: owner,
    subscriptions: [{ ...row, agentId: agent }],
    audit: [],
  });
  m.catalog.mockResolvedValue({
    ownerId: owner,
    plans: [{ id: planId, name: "CI plan", status: "draft" }],
    prices: [
      {
        id,
        plan_id: planId,
        version: 1,
        price_twd: 299,
        listing_quota: 15,
        duration_days: 30,
        effective_at: "2099-01-01T00:00:00Z",
      },
      {
        id: priceId,
        plan_id: planId,
        version: 2,
        price_twd: 399,
        listing_quota: 50,
        duration_days: 60,
        effective_at: "2099-02-01T00:00:00Z",
      },
    ],
    audit: [],
  });
  m.own.mockResolvedValue({ ownerId: agent, subscriptions: [{ ...row, ownerId: agent }] });
  m.create.mockResolvedValue({ ownerId: owner });
  m.cancel.mockResolvedValue({ ownerId: owner });
});
afterEach(() => {
  cleanup();
  client.clear();
});
function founder() {
  return render(
    <QueryClientProvider client={client}>
      <SubscriptionHQ userId={owner} />
    </QueryClientProvider>,
  );
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function confirm() {
  fireEvent.click(screen.getByRole("checkbox", { name: /確認房仲/ }));
}
describe("subscription HQ", () => {
  it("selects only the applicable version and requires confirmation", async () => {
    founder();
    await screen.findByLabelText("房仲會員 UUID");
    fill("房仲會員 UUID", agent);
    fill("預定開始時間（裝置本地時間）", "2099-03-01T12:00");
    expect(screen.queryByRole("option", { name: /CI plan V1/ })).not.toBeInTheDocument();
    fill("適用價格版本", priceId);
    expect(screen.getByText(/預計到期：/)).toBeInTheDocument();
    fill("訂閱異動原因", "create test");
    const submit = screen.getByRole("button", { name: "確認訂閱草稿異動" });
    expect(submit).toBeDisabled();
    confirm();
    fireEvent.click(submit);
    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        data: {
          expectedOwner: owner,
          agentId: agent,
          priceId,
          starts: new Date("2099-03-01T12:00").toISOString(),
          reason: "create test",
        },
      }),
    );
  });

  it("cancels only a selected draft with a reason", async () => {
    founder();
    await screen.findByLabelText("訂閱操作");
    fill("訂閱操作", "cancel");
    fill("選擇待取消草稿", id);
    fill("訂閱異動原因", "cancel test");
    confirm();
    fireEvent.click(screen.getByRole("button", { name: "確認訂閱草稿異動" }));
    await waitFor(() =>
      expect(m.cancel).toHaveBeenCalledWith({
        data: { expectedOwner: owner, subscriptionId: id, reason: "cancel test" },
      }),
    );
  });
  it("hides data when founder authorization fails", async () => {
    m.founder.mockRejectedValue(new Error("forbidden"));
    founder();
    expect(await screen.findByText("無法確認訂閱管理資料")).toBeInTheDocument();
    expect(screen.queryByLabelText("房仲會員 UUID")).not.toBeInTheDocument();
  });
});
describe("own subscriptions", () => {
  it("shows actual and hypothetical quota separately, without mutation controls", async () => {
    render(
      <QueryClientProvider client={client}>
        <OwnSubscriptions userId={agent} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("剩餘 3件")).toBeInTheDocument();
    expect(screen.getByText("假設剩餘 38件")).toBeInTheDocument();
    expect(screen.getByText("草稿不授予刊登權限，也不會產生扣款。")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /取消/ })).not.toBeInTheDocument();
  });
  it("does not show a previous owner's data after switching", async () => {
    const view = (id: string) => (
      <QueryClientProvider client={client}>
        <OwnSubscriptions key={id} userId={id} />
      </QueryClientProvider>
    );
    const rendered = render(view(agent));
    await screen.findByText("剩餘 3件");
    rendered.rerender(view(owner));
    expect(await screen.findByText("無法確認本人訂閱資料")).toBeInTheDocument();
    expect(screen.queryByText("剩餘 3件")).not.toBeInTheDocument();
  });
});
