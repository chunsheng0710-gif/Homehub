import type { District } from "@/types/listing";

export const CITY_NAMES = { taichung: "台中市" } as const;

export const DISTRICTS: District[] = [
  { id: "xitun", cityId: "taichung", name: "西屯區" },
  { id: "nantun", cityId: "taichung", name: "南屯區" },
  { id: "beitun", cityId: "taichung", name: "北屯區" },
  { id: "west", cityId: "taichung", name: "西區" },
  { id: "north", cityId: "taichung", name: "北區" },
  { id: "taiping", cityId: "taichung", name: "太平區" },
];

export const PROPERTY_TYPE_NAMES = {
  apartment: "華廈",
  elevator_building: "電梯大樓",
  townhouse: "透天厝",
  walkup: "公寓",
  studio: "套房",
} as const;
