import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MortgageCalculator } from "./MortgageCalculator";

describe("public mortgage calculator", () => {
  it("calculates a zero-interest loan and rejects invalid inputs", () => {
    render(<MortgageCalculator initialPrice={1200000} />);
    fireEvent.change(screen.getByRole("slider", { name: /調整貸款比例/ }), {
      target: { value: "65" },
    });
    expect(screen.getByText("貸款 65%", { exact: true })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("貸款成數（%）"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("年利率（%）"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("貸款年期（年）"), { target: { value: "10" } });
    const timeline = screen.getByRole("slider", { name: "查看還款月份" });
    fireEvent.change(timeline, { target: { value: "60" } });
    expect(screen.getByText(/剩餘本金 600,000 元/)).toBeTruthy();
    fireEvent.change(timeline, { target: { value: "120" } });
    expect(screen.getByText(/剩餘本金 0 元/)).toBeTruthy();
    expect(screen.getAllByText("10,000 元")).toHaveLength(2);
    expect(screen.getByRole("img", { name: "頭期款與貸款比例圖" })).toBeTruthy();
    expect(screen.getByText("貸款 100%", { exact: true })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("寬限期（月）"), { target: { value: "120" } });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("slider", { name: "查看還款月份" })).toBeNull();
    expect(screen.queryByText("10,000 元")).toBeNull();
    expect(screen.queryByRole("img", { name: "頭期款與貸款比例圖" })).toBeNull();
  });
});
it("counts itemized expenses once and leaves incomplete costs unknown", () => {
  render(<MortgageCalculator initialPrice={1200000} management="2000" />);
  const fill = (label: string, v: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
  fill("貸款成數（%）", "100");
  fill("年利率（%）", "0");
  fill("貸款年期（年）", "10");
  fill("稅費、保險與維護（元／年）", "48000");
  fireEvent.click(screen.getByLabelText("分項估算年費"));
  fill("稅費（元／年）", "6000");
  fill("保險（元／年）", "3000");
  expect(screen.getByText(/待補齊月費與年費/)).toBeTruthy();
  fill("維護（元／年）", "3000");
  expect(screen.getByText(/首月總持有成本約.*13,000 元/)).toBeTruthy();
});
