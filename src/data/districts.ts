import type { District } from "@/types/listing";

export const CITY_NAMES = { taichung: "台中市" } as const;

export const DISTRICTS: District[] = [
  { id: "xitun", cityId: "taichung", name: "西屯區" },
  { id: "nantun", cityId: "taichung", name: "南屯區" },
  { id: "beitun", cityId: "taichung", name: "北屯區" },
  { id: "west", cityId: "taichung", name: "西區" },
  { id: "north", cityId: "taichung", name: "北區" },
  { id: "taiping", cityId: "taichung", name: "太平區" },
  { id: "central", cityId: "taichung", name: "中區" },
  { id: "east", cityId: "taichung", name: "東區" },
  { id: "south", cityId: "taichung", name: "南區" },
  { id: "fengyuan", cityId: "taichung", name: "豐原區" },
  { id: "dongshi", cityId: "taichung", name: "東勢區" },
  { id: "dajia", cityId: "taichung", name: "大甲區" },
  { id: "qingshui", cityId: "taichung", name: "清水區" },
  { id: "shalu", cityId: "taichung", name: "沙鹿區" },
  { id: "wuqi", cityId: "taichung", name: "梧棲區" },
  { id: "houli", cityId: "taichung", name: "后里區" },
  { id: "shengang", cityId: "taichung", name: "神岡區" },
  { id: "tanzi", cityId: "taichung", name: "潭子區" },
  { id: "daya", cityId: "taichung", name: "大雅區" },
  { id: "xinshe", cityId: "taichung", name: "新社區" },
  { id: "shigang", cityId: "taichung", name: "石岡區" },
  { id: "waipu", cityId: "taichung", name: "外埔區" },
  { id: "daan", cityId: "taichung", name: "大安區" },
  { id: "wuri", cityId: "taichung", name: "烏日區" },
  { id: "dadu", cityId: "taichung", name: "大肚區" },
  { id: "longjing", cityId: "taichung", name: "龍井區" },
  { id: "wufeng", cityId: "taichung", name: "霧峰區" },
  { id: "dali", cityId: "taichung", name: "大里區" },
  { id: "heping", cityId: "taichung", name: "和平區" },
];

export const PROPERTY_TYPE_NAMES = {
  apartment: "華廈",
  elevator_building: "電梯大樓",
  townhouse: "透天厝",
  walkup: "公寓",
  studio: "套房",
} as const;
