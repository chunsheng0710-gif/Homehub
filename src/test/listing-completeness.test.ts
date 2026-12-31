import { expect, it } from "vitest";
import { report } from "@/lib/listing-completeness";
import { questions, type Answers } from "@/lib/listing-disclosure";
import { composeDetails, splitDetails, blankExtras, validExtras } from "@/lib/listing-area";
function summary(answers: Answers) {
  return report({ description: composeDetails("", { ...blankExtras(), answers }) });
}
it("counts explicit problems the same as a negative response and never promotes unknown", () => {
  expect(report({}).percent).toBe(0);
  expect(summary({ leak: "待確認" }).done).toBe(0);
  expect(summary({ leak: "未發現" }).done).toBe(1);
  expect(summary({ leak: "有紀錄" }).done).toBe(1);
  expect(summary({ leak: "有紀錄" }).flags[0]?.label).toBe("漏水紀錄");
  expect(summary({ leak: "未發現" }).flags).toHaveLength(0);
});
it("retains a real zero fee and new construction age without counting prose as evidence", () => {
  const r = report({
    building_age_years: 0,
    description: composeDetails("沒有漏水", { ...blankExtras(), fee: "0" }),
  });
  expect(r.done).toBe(3);
  expect(r.percent).toBe(20);
  expect(r.missing.map((x) => x.label)).toContain("漏水紀錄");
});
it("round trips all public disclosures with route and equipment fields", () => {
  const answers: Answers = {};
  for (const q of questions) answers[q.key] = q.options[0];
  const e = {
    ...blankExtras(),
    answers,
    fee: "123",
    aspect: "東",
    tags: ["電梯"],
    stops: [{ kind: "公園" as const, name: "測試公園", walk: "200", drive: "" }],
  };
  const description = composeDetails("測試", e);
  expect(splitDetails(description)).toEqual({ extras: e, text: "測試" });
  const complete = report({ floor: 3, total_floors: 6, building_age_years: 0, description });
  expect(complete.percent).toBe(100);
  expect(complete.flags).toHaveLength(4);
});
it("does not parse fabricated attestations, noncanonical duplicates, addresses or unknown answers", () => {
  for (const value of ["已獲官方認證", "公園路123號", "有紀錄\n揭露｜漏水紀錄｜未發現"]) {
    const e = { ...blankExtras(), answers: { leak: value } };
    expect(validExtras(e)).toBe(false);
    const raw = composeDetails("說明", e);
    expect(splitDetails(raw).text).toBe(raw);
    expect(report({ description: raw }).flags).toHaveLength(0);
  }
});
