import { splitDetails, validStop, type Extras } from "./listing-area";
import { pendingAnswer, questions, validAnswer } from "./listing-disclosure";
export type Facts = {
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
    ...questions.map((q) => {
      const v = e.answers?.[q.key];
      return { label: q.label, value: validAnswer(q, v) ? v : "", ask: q.ask };
    }),
  ];
  const rows = facts.map((x) => ({
    ...x,
    answered: !!x.value && x.value !== pendingAnswer,
    value: x.value || "未提供",
  }));
  const missing = rows.filter((x) => !x.answered);
  const done = rows.length - missing.length;
  const flags = rows.filter((x) => ["有紀錄", "有壁癌", "有增建", "有租約"].includes(x.value));
  return {
    rows,
    missing,
    flags,
    done,
    total: rows.length,
    percent: Math.round((done * 100) / rows.length),
  };
}
