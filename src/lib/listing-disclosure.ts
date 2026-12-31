// Stable keys and allowed responses. Only explicit answers are treated as disclosures.
export const questions = [
  {
    key: "structure",
    label: "建築構造",
    options: ["鋼筋混凝土", "鋼骨", "鋼骨鋼筋混凝土", "加強磚造", "磚造", "木造"],
    ask: "建物謄本登記的主要建材是什麼？",
  },
  {
    key: "usage",
    label: "登記用途",
    options: ["住家用", "住商用", "商業用", "辦公用", "工業用"],
    ask: "可否核對建物謄本的登記用途？",
  },
  {
    key: "leak",
    label: "漏水紀錄",
    options: ["有紀錄", "未發現"],
    ask: "哪些位置曾漏水？是否有修繕與保固紀錄？",
  },
  {
    key: "wall",
    label: "壁癌現況",
    options: ["有壁癌", "未發現"],
    ask: "窗邊、外牆及浴室背牆有無潮濕或剝落？",
  },
  {
    key: "extension",
    label: "增建情形",
    options: ["有增建", "無增建"],
    ask: "現況和建物平面圖有無差異？增建範圍在哪裡？",
  },
  {
    key: "lease",
    label: "租約現況",
    options: ["有租約", "無租約"],
    ask: "是否有現行租約？何時到期、能否如期交屋？",
  },
  {
    key: "handover",
    label: "可交屋時間",
    options: ["可立即交屋", "一個月內", "一至三個月", "三個月以上"],
    ask: "最早可點交或入住的日期是哪一天？",
  },
  {
    key: "repair",
    label: "水電更新",
    options: ["已全部更新", "部分更新", "未更新"],
    ask: "水管與電線最後一次更新的年份及範圍？",
  },
] as const;
export type Question = (typeof questions)[number];
export type Answers = Partial<Record<Question["key"], string>>;
export const pendingAnswer = "待確認";
export function validAnswer(q: Question, v: unknown) {
  return v === pendingAnswer || q.options.some((o) => o === v);
}
export function validAnswers(answers: Answers = {}) {
  return Object.entries(answers).every(([key, value]) =>
    questions.some((q) => q.key === key && validAnswer(q, value)),
  );
}
