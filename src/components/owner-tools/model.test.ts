import { describe, expect, it } from "vitest";
import { initialDraft, parseOwnerDraft } from "./model";
describe("owner local-only preparation", () => {
  it("accepts a minimal draft and official city/district combinations", () => {
    expect(parseOwnerDraft(initialDraft)).toEqual(initialDraft);
    const draft = {
      ...initialDraft,
      city: "高雄市",
      district: "路竹區",
      sizePing: "20.5",
      targetTwd: "2000000",
      completed: ["area"],
    };
    expect(parseOwnerDraft(draft)).toEqual(draft);
  });
  it("rejects arbitrary addresses, cross-city districts, foreign fields, duplicate and invalid checklist IDs", () => {
    for (const bad of [
      { ...initialDraft, city: "台中市", district: "路竹區" },
      { ...initialDraft, exactAddress: "private" },
      { ...initialDraft, city: "私人地址" },
      { ...initialDraft, completed: ["area", "area"] },
      { ...initialDraft, completed: ["unknown"] },
      { ...initialDraft, targetTwd: "-1" },
      { ...initialDraft, sizePing: "0" },
      { ...initialDraft, mode: "publish" },
    ])
      expect(parseOwnerDraft(bad)).toBeNull();
  });
});
