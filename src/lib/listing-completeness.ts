import { splitDetails, validStop, type Extras } from "./listing-area";
import { pendingAnswer, questions, validAnswer } from "./listing-disclosure";
export type Facts = {
  area_ping?: number | null;
  floor?: number | null;
  total_floors?: number | null;
  building_age_years?: number | null;
  description?: string | null;
};
export function report(f: Facts, extra?: Extras, body?: string) {
  const parsed = splitDetails(f.description ?? "");
  const e = extra ?? parsed.extras;
  const facts = [
    {
      label: "樓層與總樓層",
      value:
        f.floor != null && f.total_floors != null ? f.floor + " / " + f.total_floors + " 樓" : "",
      ask: "所在樓層與總樓層是多少？",
    },
    {
      label: "屋齡",
      value: f.building_age_years != null ? f.building_age_years + " 年" : "",
      ask: "建物何時完工？",
    },
    {
      label: "管理費",
      value: /^\d{1,6}$/.test(e.fee) ? Number(e.fee).toLocaleString("zh-TW") + " 元／月" : "",
      ask: "每月管理費多少？車位費是否另計？",
    },
    { label: "主要採光面", value: e.aspect, ask: "主要採光朝向和日照時段？" },
    { label: "設備", value: e.tags.join("、"), ask: "交屋會保留哪些設備？" },
    {
      label: "周邊路程",
      value: e.stops.some(
        (s) =>
          validStop(s.name) && [s.walk, s.drive].some((n) => /^\d{1,6}$/.test(n) && Number(n) > 0),
      )
        ? "有地標與距離"
        : "",
      ask: "步行到最近的商店或車站實際有多遠？",
    },
    {
      label: "物件介紹",
      value: (body ?? parsed.text).trim() ? "已提供" : "",
      ask: "屋況、採光及周圍噪音有何注意事項？",
    },
    { label: "建商", value: e.builder ?? "", ask: "建商登記名稱與建照資料是否相符？" },
    { label: "完工年份", value: e.built ?? "", ask: "建物完成日期及使用執照核發日期為何？" },
    ...questions.map((q) => {
      const v = e.answers?.[q.key];
      const value = validAnswer(q, v) ? v : "";
      return {
        label: q.label,
        value:
          q.key === "basis" &&
          value === "刊登坪數同權狀總坪數" &&
          f.area_ping != null &&
          f.area_ping > 0
            ? f.area_ping + " 坪（同刊登）"
            : value,
        ask: q.ask,
      };
    }),
  ];
  const rows = facts.map((x) => {
    const evidence = e.evidence?.[x.label];
    const state = !x.value
      ? "未提供"
      : x.value === "不適用"
        ? "不適用"
        : x.value === pendingAnswer ||
            evidence?.source === "尚待查證" ||
            ["已申請調閱", "已安排評估", "已安排檢查", "已安排檢測"].includes(x.value)
          ? "待確認"
          : "已揭露";
    return { ...x, evidence, state, answered: state === "已揭露", value: x.value || "未提供" };
  });
  const applicable = rows.filter((x) => x.state !== "不適用");
  const missing = applicable.filter((x) => !x.answered);
  const done = applicable.length - missing.length;
  const flags = rows.filter((x) =>
    [
      "有紀錄",
      "有壁癌",
      "有增建",
      "有租約",
      "有抵押權",
      "有其他權利或限制",
      "未辦保存登記",
      "僅移轉持分",
      "刊登坪數與權狀不同",
    ].includes(x.value),
  );
  return {
    rows,
    missing,
    flags,
    done,
    total: applicable.length,
    percent: Math.round((done * 100) / applicable.length),
  };
}
