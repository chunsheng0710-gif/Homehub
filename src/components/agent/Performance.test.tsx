import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { it, vi, afterEach, expect } from "vitest";
import { Performance } from "./Performance";
const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/insights.functions", () => ({ readMetrics: read }));
afterEach(() => {
  cleanup();
  read.mockReset();
});
function show(lid: string | null) {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <Performance userId="owner" lid={lid} />
    </QueryClientProvider>,
  );
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: lid ? "物件成效" : "今日營運快照" }));
}
it("loads only expanded founder metrics, shows the correct cohort and refreshes", async () => {
  read.mockResolvedValue({
    owner: "owner",
    overview: { day: "2026-12-30", members: 0, agents: 0, newListings: 1, offline: 1 },
    funnel: { drafts: 10, authorized: 4, online: 3 },
  });
  show(null);
  expect(await screen.findByText(/曾授權物件中仍公開 75.0%/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "立即更新統計" }));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
});
it("does not display another account's numbers", async () => {
  read.mockResolvedValue({ owner: "other", overview: { members: 999 } });
  show(null);
  expect(await screen.findByText(/重新確認權限/)).toBeVisible();
  expect(screen.queryByText("999")).toBeNull();
});
it("shows the current confirmed share of distinct contacts", async () => {
  read.mockResolvedValue({
    owner: "owner",
    stats: { day: "2026-12-30", views: Array(30).fill(0), contacts: 8, bookings: 2, saved: 0 },
  });
  show("listing");
  expect(await screen.findByText(/詢問會員中已確認看房 25.0%/)).toBeVisible();
});
