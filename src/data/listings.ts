import type { Listing } from "@/types/listing";
import { PHOTOS as P } from "./images";

// Fictional sample listings. Street names are invented; none of these properties exist.
type Seed = Omit<Listing, "isSample" | "cityId" | "listedAt" | "description">;
const seeds: Seed[] = [
  { id: "s-101", title: "七期景觀三房・高樓層採光", transactionType: "sale", propertyType: "elevator_building", districtId: "xitun", streetLabel: "晴川路（虛構）", price: 28_800_000, areaPing: 45.2, bedrooms: 3, livingRooms: 2, bathrooms: 2, floor: 18, totalFloors: 26, buildingAgeYears: 4, hasParking: true, images: [P.tower, P.living, P.kitchen], agentId: "a1", featured: true },
  { id: "s-102", title: "南屯新古典電梯兩房", transactionType: "sale", propertyType: "elevator_building", districtId: "nantun", streetLabel: "楓禾街（虛構）", price: 18_800_000, areaPing: 32.6, bedrooms: 2, livingRooms: 2, bathrooms: 1, floor: 9, totalFloors: 15, buildingAgeYears: 7, hasParking: true, images: [P.living, P.bedroom], agentId: "a2", featured: true },
  { id: "s-103", title: "北屯雙車位透天別墅", transactionType: "sale", propertyType: "townhouse", districtId: "beitun", streetLabel: "松影巷（虛構）", price: 32_500_000, areaPing: 68.0, bedrooms: 5, livingRooms: 2, bathrooms: 4, floor: 1, totalFloors: 4, buildingAgeYears: 9, hasParking: true, images: [P.townhouse, P.kitchen], agentId: "a3", featured: true },
  { id: "s-104", title: "太平首購兩房・近公園", transactionType: "sale", propertyType: "apartment", districtId: "taiping", streetLabel: "光禾路（虛構）", price: 9_680_000, areaPing: 28.4, bedrooms: 2, livingRooms: 1, bathrooms: 1, floor: 5, totalFloors: 12, buildingAgeYears: 12, hasParking: false, images: [P.balcony, P.living], agentId: "a1", featured: false },
  { id: "s-105", title: "西區勤美生活圈・精緻三房", transactionType: "sale", propertyType: "elevator_building", districtId: "west", streetLabel: "青桐街（虛構）", price: 22_300_000, areaPing: 38.9, bedrooms: 3, livingRooms: 2, bathrooms: 2, floor: 11, totalFloors: 14, buildingAgeYears: 6, hasParking: true, images: [P.kitchen, P.living], agentId: "a2", featured: false },
  { id: "s-106", title: "北區一中商圈公寓", transactionType: "sale", propertyType: "walkup", districtId: "north", streetLabel: "書香路（虛構）", price: 12_500_000, areaPing: 30.1, bedrooms: 3, livingRooms: 1, bathrooms: 1, floor: 3, totalFloors: 5, buildingAgeYears: 28, hasParking: false, images: [P.bedroom, P.living], agentId: "a3", featured: false },
  { id: "r-201", title: "西屯水湳全新兩房・可寵物", transactionType: "rent", propertyType: "elevator_building", districtId: "xitun", streetLabel: "雲杉路（虛構）", price: 32_000, areaPing: 26.5, bedrooms: 2, livingRooms: 1, bathrooms: 1, floor: 12, totalFloors: 22, buildingAgeYears: 2, hasParking: true, images: [P.living, P.balcony], agentId: "a1", featured: true },
  { id: "r-202", title: "南屯文心路景觀套房", transactionType: "rent", propertyType: "studio", districtId: "nantun", streetLabel: "向陽街（虛構）", price: 15_500, areaPing: 10.2, bedrooms: 1, livingRooms: 0, bathrooms: 1, floor: 8, totalFloors: 14, buildingAgeYears: 5, hasParking: false, images: [P.bedroom, P.kitchen], agentId: "a2", featured: true },
  { id: "r-203", title: "北屯捷運旁三房家庭宅", transactionType: "rent", propertyType: "elevator_building", districtId: "beitun", streetLabel: "竹風路（虛構）", price: 25_000, areaPing: 34.0, bedrooms: 3, livingRooms: 2, bathrooms: 2, floor: 7, totalFloors: 16, buildingAgeYears: 8, hasParking: true, images: [P.kitchen, P.living], agentId: "a3", featured: true },
  { id: "r-204", title: "西區美術館旁文青一房", transactionType: "rent", propertyType: "apartment", districtId: "west", streetLabel: "藝苑巷（虛構）", price: 18_000, areaPing: 15.8, bedrooms: 1, livingRooms: 1, bathrooms: 1, floor: 4, totalFloors: 7, buildingAgeYears: 15, hasParking: false, images: [P.balcony, P.bedroom], agentId: "a1", featured: false },
  { id: "r-205", title: "北區學區兩房・近中友", transactionType: "rent", propertyType: "walkup", districtId: "north", streetLabel: "學府街（虛構）", price: 16_800, areaPing: 22.0, bedrooms: 2, livingRooms: 1, bathrooms: 1, floor: 2, totalFloors: 5, buildingAgeYears: 30, hasParking: false, images: [P.living, P.kitchen], agentId: "a2", featured: false },
  { id: "r-206", title: "太平整層透天・含車庫", transactionType: "rent", propertyType: "townhouse", districtId: "taiping", streetLabel: "稻香路（虛構）", price: 28_000, areaPing: 52.0, bedrooms: 4, livingRooms: 2, bathrooms: 3, floor: 1, totalFloors: 3, buildingAgeYears: 18, hasParking: true, images: [P.townhouse, P.living], agentId: "a3", featured: false },
];

// Fictional listing dates and descriptions.
const extra: Record<string, { listedAt: string; description: string }> = {
  "s-101": { listedAt: "2026-11-28", description: "（範例描述）高樓層三面採光，客廳可眺望城市景觀，社區設有健身房與交誼廳，步行可達商圈。" },
  "s-102": { listedAt: "2026-11-20", description: "（範例描述）新古典風格電梯大樓，格局方正好規劃，適合小家庭首購或換屋。" },
  "s-103": { listedAt: "2026-11-12", description: "（範例描述）四層樓透天別墅，附雙車位與前院，生活機能完整，適合三代同堂。" },
  "s-104": { listedAt: "2026-12-02", description: "（範例描述）總價親民的兩房，近公園綠地，通勤方便，首購族友善。" },
  "s-105": { listedAt: "2026-11-05", description: "（範例描述）位於熱鬧生活圈，室內精緻裝潢，含平面車位，屋況維持良好。" },
  "s-106": { listedAt: "2026-10-30", description: "（範例描述）商圈旁老公寓三房，空間寬敞，適合自住或重新設計。" },
  "r-201": { listedAt: "2026-12-04", description: "（範例描述）全新電梯大樓兩房，可養寵物，附家具家電，可隨時入住。" },
  "r-202": { listedAt: "2026-11-25", description: "（範例描述）景觀套房，採光明亮，含管理費，適合單身上班族。" },
  "r-203": { listedAt: "2026-11-18", description: "（範例描述）近捷運站的三房家庭宅，含車位，社區管理完善。" },
  "r-204": { listedAt: "2026-11-09", description: "（範例描述）文青風一房一廳，鄰近美術館與綠園道，生活步調悠閒。" },
  "r-205": { listedAt: "2026-11-01", description: "（範例描述）學區兩房公寓，近商圈與學校，租金實惠。" },
  "r-206": { listedAt: "2026-10-26", description: "（範例描述）整層透天出租，含車庫與前院，適合家庭或小型工作室。" },
};

// Only information already stated in the fictional descriptions is structured.
// Missing area breakdowns, fees and registration details must not be guessed.
const details: Record<string, Partial<Pick<Listing, "facilities" | "features" | "parkingType" | "parkingSpaces" | "managementFeeIncludedInRent">>> = {
  "s-101": { facilities: ["健身房", "交誼廳"], features: ["高樓層", "三面採光", "城市景觀"] },
  "s-102": { features: ["格局方正"] },
  "s-103": { parkingSpaces: 2, facilities: ["前院"], features: ["四層樓透天"] },
  "s-104": { features: ["鄰近公園綠地"] },
  "s-105": { parkingType: "平面車位", features: ["精緻裝潢"] },
  "s-106": { features: ["空間寬敞"] },
  "r-201": { facilities: ["家具", "家電"], features: ["可養寵物"] },
  "r-202": { managementFeeIncludedInRent: true, features: ["採光明亮"] },
  "r-203": { features: ["鄰近捷運", "社區管理"] },
  "r-204": { features: ["一房一廳", "鄰近綠園道"] },
  "r-205": { features: ["鄰近學校"] },
  "r-206": { parkingType: "車庫", facilities: ["前院"] },
};

export const SAMPLE_LISTINGS: Listing[] = seeds.map((s) => ({
  ...s,
  isSample: true,
  cityId: "taichung",
  listedAt: extra[s.id]?.listedAt ?? "2026-10-01",
  description: extra[s.id]?.description ?? "",
  mainBuildingAreaPing: null,
  accessoryBuildingAreaPing: null,
  sharedAreaPing: null,
  landAreaPing: null,
  buildingStructure: null,
  registeredUsage: null,
  managementFeeTwd: null,
  managementFeeFrequency: null,
  managementFeeIncludedInRent: null,
  parkingType: null,
  parkingSpaces: null,
  parkingPriceIncluded: null,
  facilities: null,
  features: null,
  communityName: null,
  updatedAt: null,
  ...details[s.id],
}));