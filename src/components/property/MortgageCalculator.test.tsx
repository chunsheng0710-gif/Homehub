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
    expect(screen.getAllByText("10,000 元")).toHaveLength(2);
    expect(screen.getByRole("img", { name: "頭期款與貸款比例圖" })).toBeTruthy();
    expect(screen.getByText("貸款 100%", { exact: true })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("寬限期（月）"), { target: { value: "120" } });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText("10,000 元")).toBeNull();
    expect(screen.queryByRole("img", { name: "頭期款與貸款比例圖" })).toBeNull();
  });
});
