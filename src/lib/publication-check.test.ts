import { expect, it } from "vitest";
import { photoTotals, publicationError, publishHint } from "./publication-check";
it("reports only ready photos of the selected owner page while keeping unknown distinct", () => {
  const rows = [
    { listing_id: "a", ready: true },
    { listing_id: "b", ready: false },
    { listing_id: "other", ready: true },
  ];
  expect([...photoTotals(["a", "b"], rows)!]).toEqual([
    ["a", 1],
    ["b", 0],
  ]);
  expect(photoTotals(["a"], null)).toBeNull();
  expect(photoTotals(["a"], Array(30).fill(rows[0]))?.get("a")).toBe(30);
  expect(photoTotals(["a"], Array(31).fill(rows[0]))).toBeNull();
});
it("distinguishes edits, limits and missing consent", () => {
  expect(publishHint(true, 1, false, true, true)).toContain("關閉照片");
  expect(publishHint(true, 1, true, false, true)).toContain("編輯");
  expect(publishHint(false, 0, false, false, false)).toContain("到期");
  expect(publishHint(true, 0, false, false, true)).toContain("已滿");
  expect(publishHint(true, 1, false, false, false)).toContain("聲明");
  expect(publishHint(true, 1, false, false, true)).toContain("已勾選");
});
it("maps known errors without echoing server details", () => {
  expect(publicationError("Stale listing")).toContain("重新勾選");
  expect(publicationError("Private address in public fields")).toContain("門牌");
  expect(publicationError("External source or precise coordinates")).toContain("精確座標");
  expect(publicationError("secret payload")).not.toContain("secret");
});
