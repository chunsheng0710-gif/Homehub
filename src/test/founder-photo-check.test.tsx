import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FounderPhotoCheck } from "@/components/founder/FounderPhotoCheck";

afterEach(cleanup);

describe("local founder photo check", () => {
  it("rejects unsupported files and permits clearing the result", async () => {
    render(<FounderPhotoCheck />);
    expect(screen.getByText(/僅在這台手機處理測試照片/)).toBeInTheDocument();
    const input = screen.getByLabelText("選擇測試照片");
    fireEvent.change(input, {
      target: { files: [new File(["not an image"], "fixture.heic", { type: "image/heic" })] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("照片驗收未通過");
    fireEvent.click(screen.getByRole("button", { name: "清除測試結果" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(input).toBeEnabled();
  });
});
