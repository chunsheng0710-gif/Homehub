import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const m = vi.hoisted(() => ({
  user: { id: "70000000-0000-4000-8000-000000000001" } as { id: string } | null,
  get: vi.fn(),
  favorite: vi.fn(),
  save: vi.fn(),
  view: vi.fn(),
  shared: vi.fn(),
  hash: "",
  clear: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: m.user, isLoading: false }),
}));
vi.mock("@tanstack/react-router", () => ({
  useLocation: ({ select }: { select: (l: { hash: string }) => boolean }) =>
    select({ hash: m.hash }),
  Link: ({ children }: { children: ReactNode }) => <a href="#test">{children}</a>,
}));
vi.mock("@/lib/insights.functions", () => ({ sharedView: m.shared }));
vi.mock("@/lib/member-workspace.functions", () => ({
  getMemberWorkspace: m.get,
  changeMemberFavorite: m.favorite,
  saveMemberSearch: m.save,
  recordMemberView: m.view,
  clearMemberViews: m.clear,
  removeMemberSearch: m.remove,
}));
import { ListingMemberActions } from "@/components/member/ListingMemberActions";
import { SaveSearch } from "@/components/member/SaveSearch";
import { MemberWorkspace } from "@/components/member/MemberWorkspace";

const a = "70000000-0000-4000-8000-000000000001";
const b = "70000000-0000-4000-8000-000000000002";
const listing = "12345678-1234-4234-8234-000000000001";
const empty = (ownerId: string) => ({ ownerId, favorites: [], searches: [], views: [] });
let client: QueryClient;
beforeEach(() => {
  vi.resetAllMocks();
  m.user = { id: a };
  m.hash = "";
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.get.mockImplementation(async ({ data }) => empty(data.expectedOwner));
  for (const fn of [m.favorite, m.save, m.view, m.shared, m.clear, m.remove]) {
    fn.mockResolvedValue({ ownerId: a });
  }
});
afterEach(() => {
  cleanup();
  client.clear();
});
function wrap(children: ReactNode) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("member workspace interface", () => {
  it("requires login for favorites", () => {
    m.user = null;
    render(wrap(<ListingMemberActions listingId={listing} />));
    expect(screen.getByText("登入後收藏物件")).toBeInTheDocument();
    expect(m.get).not.toHaveBeenCalled();
  });

  it("saves and removes favorites with the expected owner", async () => {
    let saved = false;
    m.get.mockImplementation(async () => ({
      ...empty(a),
      favorites: saved ? [{ reference: { listing_id: listing }, listing: null }] : [],
    }));
    m.favorite.mockImplementation(async ({ data }) => {
      saved = data.save;
      return { ownerId: a };
    });
    render(wrap(<ListingMemberActions listingId={listing} />));
    const add = await screen.findByRole("button", { name: "收藏物件" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const remove = await screen.findByRole("button", { name: "取消收藏" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    await waitFor(() => expect(m.favorite).toHaveBeenCalledTimes(2));
    expect(m.favorite).toHaveBeenLastCalledWith({
      data: { expectedOwner: a, listingId: listing, save: false },
    });
  });

  it.each([false, true])("attributes shared history only with consent %s", async (consent) => {
    m.hash = "s";
    render(wrap(<ListingMemberActions listingId={listing} />));
    const check = await screen.findByRole("checkbox");
    await waitFor(() => expect(check).toBeEnabled());
    expect(check).not.toBeChecked();
    if (consent) fireEvent.click(check);
    expect(m.shared).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "記錄此次瀏覽" }));
    await waitFor(() => expect(consent ? m.shared : m.view).toHaveBeenCalledTimes(1));
    expect(consent ? m.view : m.shared).not.toHaveBeenCalled();
  });

  it("signals a pending explicit view and prevents duplicate records", async () => {
    let finish!: () => void;
    m.view.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ownerId: a });
        }),
    );
    render(wrap(<ListingMemberActions listingId={listing} />));
    const button = await screen.findByRole("button", { name: "記錄此次瀏覽" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(screen.getByText(/正在記錄瀏覽/)).toBeVisible();
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(m.view).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByText(/正在記錄瀏覽/)).toBeNull();
  });

  it("records history only after an explicit click", async () => {
    render(wrap(<ListingMemberActions listingId={listing} />));
    const button = await screen.findByRole("button", { name: "記錄此次瀏覽" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(m.view).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(m.view).toHaveBeenCalledWith({ data: { expectedOwner: a, listingId: listing } }),
    );
  });

  it("saves filters without pagination", async () => {
    render(wrap(<SaveSearch search={{ city: "台中市", page: 2 }} mode="sale" />));
    fireEvent.change(screen.getByLabelText("搜尋名稱"), { target: { value: "我的搜尋" } });
    fireEvent.click(screen.getByRole("button", { name: "儲存搜尋" }));
    await waitFor(() =>
      expect(m.save).toHaveBeenCalledWith({
        data: { expectedOwner: a, label: "我的搜尋", mode: "sale", filters: { city: "台中市" } },
      }),
    );
  });

  it("hides unpublished details and permits removal and history clearing", async () => {
    m.get.mockResolvedValue({
      ...empty(a),
      favorites: [{ reference: { listing_id: listing }, listing: null }],
      views: [{ reference: { listing_id: listing }, listing: null }],
    });
    render(wrap(<MemberWorkspace userId={a} />));
    expect(await screen.findAllByText("物件已不公開")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "取消收藏" }));
    await waitFor(() => expect(m.favorite).toHaveBeenCalledTimes(1));
    const clear = await screen.findByRole("button", { name: "清除全部瀏覽紀錄" });
    await waitFor(() => expect(clear).toBeEnabled());
    fireEvent.click(clear);
    await waitFor(() => expect(m.clear).toHaveBeenCalledWith({ data: { expectedOwner: a } }));
  });

  it("never displays another account's response during account switching", async () => {
    m.get.mockResolvedValue({
      ...empty(a),
      searches: [{ id: listing, label: "A private search", transaction_type: "sale", filters: {} }],
    });
    const result = render(wrap(<MemberWorkspace key={a} userId={a} />));
    expect(await screen.findByText("A private search")).toBeInTheDocument();
    result.rerender(wrap(<MemberWorkspace key={b} userId={b} />));
    expect(screen.queryByText("A private search")).not.toBeInTheDocument();
    expect(await screen.findByText("無法取得私人找房資料")).toBeInTheDocument();
    expect(screen.queryByText("A private search")).not.toBeInTheDocument();
  });
});
