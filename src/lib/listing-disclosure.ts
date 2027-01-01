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
  {
    key: "zone",
    label: "土地使用分區",
    options: ["住宅區", "商業區", "工業區", "農業區", "其他分區"],
    ask: "土地分區允許的使用方式和目前用途相符嗎？",
  },
  {
    key: "condition",
    label: "室內屋況",
    options: ["需修繕", "局部整修", "全室整修", "原始屋況"],
    ask: "哪些位置還要修繕？有估價或保固資料嗎？",
  },
  {
    key: "parking",
    label: "停車方式",
    options: ["坡道平面", "坡道機械", "升降平面", "升降機械", "另租車位", "無車位"],
    ask: "車位的權利範圍、尺寸及費用怎麼計算？",
  },
  {
    key: "shared",
    label: "公共設施",
    options: ["設有公共設施", "無公共設施", "部分停用"],
    ask: "有哪些公設可用？是否另收費或準備大修？",
  },
  {
    key: "utilities",
    label: "水電計費",
    options: ["獨立水電表", "部分分表", "共同分攤", "費用內含"],
    ask: "水電是否獨立計費？分攤方式是什麼？",
  },
  {
    key: "permit",
    label: "建造執照",
    options: ["可出示", "已申請調閱"],
    ask: "可以核對建照與核准圖說嗎？",
  },
  {
    key: "occupancy",
    label: "使用執照",
    options: ["可出示", "已申請調閱"],
    ask: "可以核對使用執照和現況嗎？",
  },
  {
    key: "seismic",
    label: "耐震評估",
    options: ["有評估紀錄", "已安排評估", "有補強紀錄"],
    ask: "耐震評估的日期、範圍與建議是什麼？",
  },
  {
    key: "fire",
    label: "消防檢查",
    options: ["有檢查紀錄", "已安排檢查", "改善中"],
    ask: "最近一次消防檢查何時完成？有待改善項目嗎？",
  },
  {
    key: "history",
    label: "歷史修繕",
    options: ["有修繕紀錄", "未曾修繕", "施工中"],
    ask: "曾整修哪些部位？有發票或保固嗎？",
  },
  {
    key: "inspection",
    label: "檢測紀錄",
    options: ["可出示授權報告", "已安排檢測"],
    ask: "可查看已授權的驗屋報告及檢測範圍嗎？",
  },

  {
    key: "basis",
    label: "權狀坪數",
    options: ["刊登坪數同權狀總坪數", "刊登坪數與權狀不同"],
    ask: "權狀總坪數是多少？主建物、附屬建物、公設及車位各佔幾坪？",
  },
  {
    key: "title",
    label: "建物權利",
    options: ["單獨所有", "共有全部移轉", "僅移轉持分", "未辦保存登記"],
    ask: "請核對建物所有權範圍、共有持分及移轉同意文件。",
  },
  {
    key: "landRight",
    label: "基地權利",
    options: ["所有權全部", "土地持分", "地上權", "承租基地"],
    ask: "基地是所有權、持分、地上權或租用？權利範圍與期限為何？",
  },
  {
    key: "restriction",
    label: "他項權利與限制",
    options: ["有抵押權", "有其他權利或限制", "謄本未見登記"],
    ask: "最新謄本是否記載抵押、查封或其他限制？如何處理及塗銷？",
  },
] as const;
export const coreLabels = [
  "漏水紀錄",
  "壁癌現況",
  "增建情形",
  "管理費",
  "可交屋時間",
  "屋齡",
  "登記用途",
  "權狀坪數",
  "停車方式",
  "建物權利",
  "基地權利",
  "他項權利與限制",
];
export const sourceLabels = ["房仲提供", "屋主提供", "官方公開資料", "授權檢測報告", "尚待查證"];
export const notes = [
  "可預約查閱去識別文件",
  "僅涵蓋部分範圍",
  "現況可能已有變動",
  "已申請調閱",
  "請現場核對",
];
export const evidenceLabels = [
  ...questions.map((q) => q.label),
  "管理費",
  "主要採光面",
  "設備",
  "周邊路程",
  "樓層與總樓層",
  "屋齡",
  "物件介紹",
  "建商",
  "完工年份",
];
export type Evidence = { source: string; date: string; note: string };
export function validEvidence(label: string, e: Evidence) {
  const date = new Date(e.date);
  return (
    evidenceLabels.includes(label) &&
    sourceLabels.includes(e.source) &&
    (!e.note || notes.includes(e.note)) &&
    (!e.date ||
      (/^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === e.date &&
        e.date <= new Date(Date.now() + 28800000).toISOString().slice(0, 10)))
  );
}
export type Question = (typeof questions)[number];
export type Answers = Partial<Record<Question["key"], string>>;
export const pendingAnswer = "待確認";
export function validAnswer(q: Question, v: unknown) {
  return v === "不適用" || v === pendingAnswer || q.options.some((o) => o === v);
}
export function validAnswers(answers: Answers = {}) {
  return Object.entries(answers).every(([key, value]) =>
    questions.some((q) => q.key === key && validAnswer(q, value)),
  );
}
