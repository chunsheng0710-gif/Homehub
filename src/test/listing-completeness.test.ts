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
  expect(r.percent).toBe(9);
  expect(r.missing.map((x) => x.label)).toContain("漏水紀錄");
});
it("round trips all public disclosures with route and equipment fields", () => {
  const answers: Answers = {};
  for (const q of questions) answers[q.key] = q.options[0];
  const e = {
    ...blankExtras(),
    answers,
    builder: "合成建設",
    built: "2020",
    fee: "123",
    aspect: "東",
    tags: ["電梯"],
    stops: [{ kind: "公園" as const, name: "測試公園", walk: "200", drive: "" }],
  };
  const description = composeDetails("測試", e);
  expect(splitDetails(description)).toEqual({ extras: e, text: "測試" });
  const complete = report({ floor: 3, total_floors: 6, building_age_years: 0, description });
  expect(complete.percent).toBe(100);
  expect(complete.flags).toHaveLength(5);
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
it("keeps source metadata separate from the disclosure score and excludes inapplicable answers", () => {
  const extras = {
    ...blankExtras(),
    answers: { wall: "有壁癌", leak: "未發現", shared: "不適用" },
    evidence: {
      漏水紀錄: { source: "尚待查證", date: "2025-12-01", note: "僅涵蓋部分範圍" },
      管理費: { source: "屋主提供", date: "", note: "" },
    },
  };
  const description = composeDetails("說明", extras);
  expect(splitDetails(description).extras).toEqual(extras);
  const r = report({ description });
  expect(r.done).toBe(2);
  expect(r.total).toBe(31);
  expect(r.rows.find((x) => x.label === "漏水紀錄")?.state).toBe("待確認");
  expect(r.rows.find((x) => x.label === "管理費")?.state).toBe("未提供");
  expect(r.flags[0]?.label).toBe("壁癌現況");
  expect(r.missing.some((x) => x.label === "公共設施")).toBe(false);
});
it("rejects invalid dates, unknown sources and embedded private data", () => {
  for (const [source, date, note] of [
    ["房仲提供", "2025-02-30", ""],
    ["房仲提供", "2999-01-01", ""],
    ["房仲提供", "", "私人門牌123號"],
    ["已官方認證", "", ""],
  ] as const)
    expect(validExtras({ ...blankExtras(), evidence: { 建商: { source, date, note } } })).toBe(
      false,
    );
  expect(validExtras({ ...blankExtras(), builder: "中山路1號" })).toBe(false);
});
it("does not substitute the advertised area for registered area without confirmation", () => {
  const label = "權狀坪數";
  const select = (description: string) =>
    report({ description, area_ping: 36.45 }).rows.find((row) => row.label === label);
  expect(select("")?.state).toBe("未提供");
  expect(
    select(composeDetails("", { ...blankExtras(), answers: { basis: "刊登坪數同權狀總坪數" } }))
      ?.value,
  ).toContain("36.45");
  expect(
    select(composeDetails("", { ...blankExtras(), answers: { basis: "刊登坪數與權狀不同" } }))
      ?.value,
  ).not.toContain("36.45");
});
