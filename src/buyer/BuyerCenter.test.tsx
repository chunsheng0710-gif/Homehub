import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { PlanDocument } from "./workspace";
const a = "70000000-0000-4000-8000-000000000001",
  b = "70000000-0000-4000-8000-000000000002";
const m = vi.hoisted(() => ({
  user: null as { id: string } | null,
  api: vi.fn(),
  inquiries: vi.fn(),
}));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: m.user, isLoading: false }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("@/components/member/useMemberWorkspace", () => ({
  useMemberWorkspace: () => ({
    data: { favorites: [], views: [], searches: [] },
    query: { isError: false },
  }),
}));
vi.mock("@/lib/inquiries.functions", () => ({ getInquiries: m.inquiries }));
vi.mock("./workspace.functions", () => ({ buyerWorkspace: m.api }));
vi.mock("./public-search", () => ({ runBuyerSearch: vi.fn(), currentPublicHomes: vi.fn() }));
vi.mock("@/components/property/DistrictSales", () => ({ DistrictSales: () => null }));
import { BuyerCenter } from "./BuyerCenter";
import { newPlan, newEntry } from "./workspace";
let client: QueryClient;
let plans: Map<string, PlanDocument[]>;
const rowId = "71000000-0000-4000-8000-000000000001",
  lid = "12345678-1234-4234-8234-000000000001";
function wrap() {
  return (
    <QueryClientProvider client={client}>
      <BuyerCenter />
    </QueryClientProvider>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.user = { id: a };
  plans = new Map([
    [
      a,
      [
        {
          id: rowId,
          version: 1,
          payload: {
            ...newPlan("私人計畫 A"),
            entries: [{ ...newEntry(lid), note: "只屬於 A 的筆記" }],
          },
        },
      ],
    ],
    [b, []],
  ]);
  m.api.mockImplementation(async ({ data }) => {
    const own = plans.get(data.expectedOwner) ?? [];
    if (data.action.op === "update") {
      plans.set(
        data.expectedOwner,
        own.map((x) =>
          x.id === data.action.id
            ? { ...x, version: x.version + 1, payload: data.action.payload }
            : x,
        ),
      );
    }
    if (data.action.op === "delete")
      plans.set(
        data.expectedOwner,
        own.filter((x) => x.id !== data.action.id),
      );
    return { ownerId: data.expectedOwner, plans: plans.get(data.expectedOwner) ?? [] };
  });
  m.inquiries.mockImplementation(async ({ data }) => ({
    ownerId: data.expectedOwner,
    scope: "consumer",
    inquiries: [],
  }));
});
afterEach(() => {
  cleanup();
  client.clear();
});
it("登入前不讀私人計畫", () => {
  m.user = null;
  render(wrap());
  expect(screen.getByText(/使用買房計畫/)).toBeInTheDocument();
  expect(m.api).not.toHaveBeenCalled();
});
it("重登隔離、刪除筆記並持久化，不將 A 資料顯示給 B", async () => {
  const view = render(wrap());
  await screen.findByRole("heading", { name: "智慧找房" });
  fireEvent.click(screen.getByRole("button", { name: "購屋清單" }));
  expect(screen.getByLabelText("私人看房筆記")).toHaveValue("只屬於 A 的筆記");
  fireEvent.click(screen.getByRole("button", { name: "清空筆記" }));
  fireEvent.click(screen.getByRole("button", { name: "儲存私人計畫" }));
  await waitFor(() => expect(plans.get(a)?.[0]?.payload.entries[0]?.note).toBe(""));
  m.user = { id: b };
  view.rerender(wrap());
  await screen.findByText(/建立第一份計畫後/);
  expect(screen.queryByDisplayValue("私人計畫 A")).not.toBeInTheDocument();
  expect(screen.queryByText("只屬於 A 的筆記")).not.toBeInTheDocument();
});
it("伺服器回傳錯誤或跨 owner 回傳時不顯示私人計畫", async () => {
  m.api.mockResolvedValue({ ownerId: b, plans: plans.get(a) });
  render(wrap());
  await screen.findByRole("alert");
  expect(screen.queryByText("私人計畫 A")).not.toBeInTheDocument();
});
