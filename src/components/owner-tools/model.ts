import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
export const preparationItems = [
  { id: "authority", text: "確認所有權及是否需其他權利人同意，向合格專業人士核對" },
  { id: "condition", text: "整理屋況、修繕及設備現況，不隱匿已知問題" },
  { id: "area", text: "核對建物面積、格局、車位及實際用途" },
  { id: "occupancy", text: "確認目前使用、入住或既有租約與交付安排" },
  { id: "documents", text: "自行保管權利證明及過往文件，僅在必要時提供予適當對象" },
  { id: "authorization", text: "確認照片及文字的使用權；委託內容與廣告稿須依適用規範確認" },
  { id: "market", text: "比較公開實價與同區資訊；刊登開價不等同成交價" },
  { id: "fees", text: "與專業人士釐清費用、契約、稅務及必要程序" },
] as const;
export type PreparationItem = (typeof preparationItems)[number]["id"];
export type OwnerDraft = {
  version: 1;
  mode: "sale" | "rent";
  city: string;
  district: string;
  building: "" | "公寓" | "電梯大樓" | "透天" | "套房" | "其他";
  sizePing: string;
  targetTwd: string;
  completed: PreparationItem[];
};
export const initialDraft: OwnerDraft = {
  version: 1,
  mode: "sale",
  city: "",
  district: "",
  building: "",
  sizePing: "",
  targetTwd: "",
  completed: [],
};
export function parseOwnerDraft(raw: unknown): OwnerDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (Object.keys(v).sort().join(",") !== Object.keys(initialDraft).sort().join(",")) return null;
  if (v["version"] !== 1 || (v["mode"] !== "sale" && v["mode"] !== "rent")) return null;
  if (
    typeof v["city"] !== "string" ||
    typeof v["district"] !== "string" ||
    (v["city"] === ""
      ? v["district"] !== ""
      : !ADMINISTRATIVE_CITIES.includes(v["city"]) ||
        (v["district"] !== "" && !districtsForCity(v["city"]).includes(v["district"])))
  )
    return null;
  if (
    typeof v["building"] !== "string" ||
    !["", "公寓", "電梯大樓", "透天", "套房", "其他"].includes(v["building"])
  )
    return null;
  if (
    typeof v["sizePing"] !== "string" ||
    (v["sizePing"] !== "" &&
      (!/^\d{1,5}(\.\d{1,2})?$/.test(v["sizePing"]) || Number(v["sizePing"]) <= 0))
  )
    return null;
  if (
    typeof v["targetTwd"] !== "string" ||
    (v["targetTwd"] !== "" &&
      (!/^\d{1,12}$/.test(v["targetTwd"]) ||
        Number(v["targetTwd"]) <= 0 ||
        Number(v["targetTwd"]) > 100000000000))
  )
    return null;
  if (
    !Array.isArray(v["completed"]) ||
    !v["completed"].every((id) => preparationItems.some((item) => item.id === id)) ||
    new Set(v["completed"]).size !== v["completed"].length
  )
    return null;
  return {
    version: 1,
    mode: v["mode"],
    city: v["city"],
    district: v["district"],
    building: v["building"] as OwnerDraft["building"],
    sizePing: v["sizePing"],
    targetTwd: v["targetTwd"],
    completed: v["completed"] as PreparationItem[],
  };
}
