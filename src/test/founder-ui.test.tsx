import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FounderHQ } from "@/components/founder/FounderHQ";

const m = vi.hoisted(() => ({
  access: vi.fn(),
  overview: vi.fn(),
  change: vi.fn(),
  draftRead: vi.fn(),
  draftSave: vi.fn(),
  proRead: vi.fn(),
  cardSave: vi.fn(),
  clientChange: vi.fn(),
}));
vi.mock("@/lib/listing-draft.functions", () => ({
  readDraft: m.draftRead,
  saveDraft: m.draftSave,
}));
vi.mock("@/lib/agent-pro.functions", () => ({
  getAgentProWorkspace: m.proRead,
  saveAgentProCard: m.cardSave,
  changeAgentProClient: m.clientChange,
  setAgentProQualification: vi.fn(),
}));
vi.mock("@/lib/founder.functions", () => ({
  getFounderAccess: m.access,
  getFounderOverview: m.overview,
  changePlatformAdmin: m.change,
}));
const a = "80000000-0000-4000-8000-000000000001";
const b = "80000000-0000-4000-8000-000000000002";
const overview = {
  ownerId: a,
  members: 3,
  activeMembers: 3,
  agents: 0,
  admins: 1,
  pendingApplications: 0,
  publishedListings: 0,
  audit: [],
};
let client: QueryClient;
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.access.mockResolvedValue({ ownerId: a, allowed: true });
  m.overview.mockResolvedValue(overview);
  m.change.mockResolvedValue({ ownerId: a, changed: true });
});
afterEach(() => {
  cleanup();
  client.clear();
});
function view(id: string) {
  return (
    <QueryClientProvider client={client}>
      <FounderHQ key={id} userId={id} />
    </QueryClientProvider>
  );
}

describe("founder HQ interface", () => {
  it("calculates the confirmed share of eligible inquiries", async () => {
    m.overview.mockResolvedValue({
      ...overview,
      viewing: { inquiries: 8, requested: 4, confirmed: 1 },
    });
    render(view(a));
    const panel = await screen.findByRole("region", { name: "看房轉換漏斗" });
    expect(within(panel).getByText(/12\.5%/)).toBeInTheDocument();
    expect(within(panel).getByRole("progressbar", { name: "目前已確認" })).toHaveAttribute(
      "value",
      "1",
    );
  });
  it("never loads overview for an ordinary administrator", async () => {
    m.access.mockResolvedValue({ ownerId: b, allowed: false });
    render(view(b));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(m.access).toHaveBeenCalled();
    expect(m.overview).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("選擇測試照片")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "開啟房仲預覽" })).not.toBeInTheDocument();
    expect(screen.queryByText("ARELVONI HQ 創辦人管理中心")).not.toBeInTheDocument();
  });

  it("shows the real form fields in founder preview without calling agent APIs", async () => {
    render(view(a));
    fireEvent.click(await screen.findByRole("button", { name: "開啟房仲預覽" }));
    const region = screen.getByRole("region", { name: "房仲預覽介面" });
    const preview = within(region);
    expect(preview.getByRole("button", { name: "上架（預覽停用）" })).toBeDisabled();
    fireEvent.click(preview.getByRole("button", { name: "新增物件（預覽）" }));
    expect(preview.getByLabelText("物件標題")).toBeInTheDocument();
    const draft = preview.getByRole("button", { name: "儲存物件（預覽停用）" });
    expect(draft).toBeDisabled();
    fireEvent.submit(draft.closest("form")!);
    fireEvent.click(preview.getByRole("button", { name: "取消" }));
    fireEvent.click(preview.getByRole("button", { name: "管理照片（預覽）" }));
    expect(preview.getByLabelText("照片上傳（預覽停用）")).toBeDisabled();
    fireEvent.click(preview.getByRole("button", { name: "開啟 Agent Pro 預覽" }));
    const card = preview.getByRole("button", { name: "儲存名片設定（預覽停用）" });
    expect(card).toBeDisabled();
    fireEvent.submit(card.closest("form")!);
    const customer = preview.getByRole("button", { name: /^新增客戶$/ });
    expect(customer).toBeDisabled();
    fireEvent.submit(customer.closest("form")!);
    expect(preview.getByRole("button", { name: "刪除客戶" })).toBeDisabled();
    expect(m.draftRead).not.toHaveBeenCalled();
    expect(m.draftSave).not.toHaveBeenCalled();
    expect(m.proRead).not.toHaveBeenCalled();
    expect(m.cardSave).not.toHaveBeenCalled();
    expect(m.clientChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "關閉房仲預覽" }));
    expect(screen.queryByRole("region", { name: "房仲預覽介面" })).not.toBeInTheDocument();
  });

  it("offers a retry without exposing privileged data when access fails", async () => {
    m.access.mockRejectedValueOnce(new Error("offline"));
    render(view(a));
    const retry = await screen.findByRole("button", { name: "重新確認管理權限" });
    expect(m.overview).not.toHaveBeenCalled();
    expect(screen.queryByText("ARELVONI HQ 創辦人管理中心")).not.toBeInTheDocument();
    fireEvent.click(retry);
    expect(await screen.findByText("ARELVONI HQ 創辦人管理中心")).toBeInTheDocument();
  });

  it("requires fresh confirmation after an unsuccessful write", async () => {
    m.change.mockRejectedValueOnce(new Error("rejected"));
    render(view(a));
    const target = await screen.findByLabelText("目標會員 UUID");
    fireEvent.change(target, { target: { value: b } });
    fireEvent.change(screen.getByLabelText("操作原因"), { target: { value: "test failure" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /確認目標會員及權限異動/ }));
    fireEvent.click(screen.getByRole("button", { name: "確認權限異動" }));
    await waitFor(() => expect(m.change).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("button", { name: "確認權限異動" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /確認目標會員及權限異動/ })).not.toBeChecked();
  });

  it("requires confirmation and sends the founder identity for grant and revoke", async () => {
    render(view(a));
    const target = await screen.findByLabelText("目標會員 UUID");
    fireEvent.change(target, { target: { value: b } });
    fireEvent.change(screen.getByLabelText("操作原因"), { target: { value: "test grant" } });
    const submit = screen.getByRole("button", { name: "確認權限異動" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /確認目標會員及權限異動/ }));
    fireEvent.click(submit);
    await waitFor(() =>
      expect(m.change).toHaveBeenCalledWith({
        data: { expectedOwner: a, targetId: b, reason: "test grant", grant: true },
      }),
    );
    const nextTarget = await screen.findByLabelText("目標會員 UUID");
    fireEvent.change(nextTarget, { target: { value: b } });
    fireEvent.change(screen.getByLabelText("操作"), { target: { value: "revoke" } });
    fireEvent.change(screen.getByLabelText("操作原因"), { target: { value: "test revoke" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /確認目標會員及權限異動/ }));
    fireEvent.click(screen.getByRole("button", { name: "確認權限異動" }));
    await waitFor(() =>
      expect(m.change).toHaveBeenLastCalledWith({
        data: { expectedOwner: a, targetId: b, reason: "test revoke", grant: false },
      }),
    );
  });

  it("hides founder audit when switching to an unauthorized account", async () => {
    m.overview.mockResolvedValue({
      ...overview,
      audit: [
        {
          id: b,
          actor_id: a,
          target_id: b,
          action: "grant_admin",
          reason: "private audit",
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
    });
    const result = render(view(a));
    expect(await screen.findByText("原因：private audit")).toBeInTheDocument();
    m.access.mockResolvedValue({ ownerId: a, allowed: true });
    result.rerender(view(b));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByText("原因：private audit")).not.toBeInTheDocument();
    expect(screen.queryByText("ARELVONI HQ 創辦人管理中心")).not.toBeInTheDocument();
  });
});
