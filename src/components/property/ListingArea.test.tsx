import { fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ListingArea } from "./ListingArea";
import { blankExtras } from "@/lib/listing-area";

vi.mock("@/lib/embed-map", async (load) => ({
  ...(await load<typeof import("@/lib/embed-map")>()),
  embedKey: "AIza" + "x".repeat(35), // synthetic only, never sent to Google by jsdom
}));

describe("optional property map", () => {
  it("requires consent, limits the query to public area, and opens one fullscreen map", () => {
    const view = render(
      <ListingArea city="台中市" district="西屯區" street="合成路555號" extras={blankExtras()} />,
    );
    expect(view.queryByTitle("Google 地圖 · 概略位置")).not.toBeInTheDocument();
    fireEvent.click(view.getByRole("button", { name: "同意並載入 Google 地圖" }));
    const inline = view.getByTitle("Google 地圖 · 概略位置");
    const url = () => new URL(view.getByTitle("Google 地圖 · 概略位置").getAttribute("src")!);
    expect(url().searchParams.get("q")).toBe("台灣台中市西屯區");
    expect(inline.getAttribute("src")).not.toContain("555");
    fireEvent.change(view.getByLabelText("附近機能分類"), { target: { value: "醫院" } });
    expect(url().pathname).toBe("/maps/embed/v1/search");
    expect(url().searchParams.get("q")).toBe("台灣台中市西屯區 附近的醫院");
    fireEvent.click(view.getByRole("button", { name: "全螢幕 Google 地圖" }));
    const modal = within(view.getByRole("dialog", { name: "全螢幕 Google 地圖" }));
    expect(view.queryByTitle("Google 地圖 · 概略位置")).not.toBeInTheDocument();
    fireEvent.click(modal.getByRole("button", { name: "切換衛星地圖" }));
    expect(
      new URL(
        modal.getByTitle("Google 地圖 · 全螢幕概略位置").getAttribute("src")!,
      ).searchParams.get("maptype"),
    ).toBe("satellite");
    fireEvent.click(modal.getByRole("button", { name: "返回物件" }));
    expect(view.getByTitle("Google 地圖 · 概略位置")).toBeInTheDocument();
    fireEvent.click(view.getByRole("button", { name: "關閉 Google 地圖" }));
    expect(view.queryByTitle("Google 地圖 · 概略位置")).not.toBeInTheDocument();
    expect(view.getByRole("link", { name: "Google 街道地圖" })).toBeInTheDocument();
  });
});
