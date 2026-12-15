// Shapes mirror the future database tables, so swapping sample data for Supabase changes only src/lib/listings.ts.
export type CityId = "taichung";
export type DistrictId =
  | "xitun"
  | "nantun"
  | "beitun"
  | "west"
  | "north"
  | "taiping"
  | "central"
  | "east"
  | "south"
  | "fengyuan"
  | "dongshi"
  | "dajia"
  | "qingshui"
  | "shalu"
  | "wuqi"
  | "houli"
  | "shengang"
  | "tanzi"
  | "daya"
  | "xinshe"
  | "shigang"
  | "waipu"
  | "daan"
  | "wuri"
  | "dadu"
  | "longjing"
  | "wufeng"
  | "dali"
  | "heping";
export type TransactionType = "sale" | "rent";
export type PropertyType = "apartment" | "elevator_building" | "townhouse" | "walkup" | "studio";

export interface District {
  id: DistrictId;
  cityId: CityId;
  name: string; // zh-TW display name
}

export interface Agent {
  id: string;
  name: string;
  company: string;
  phone: string; // fictional demo number
  isSample?: true;
  photoUrl?: string | null;
  branchName?: string | null;
  qualificationType?: string | null;
  credentialNumber?: string | null;
  verificationStatus?: "not_verified" | "verified" | null;
  publicPhone?: string | null;
  publicEmail?: string | null;
  serviceDistrictIds?: DistrictId[] | null;
}

export interface Listing {
  id: string;
  isSample: true;
  title: string;
  transactionType: TransactionType;
  propertyType: PropertyType;
  cityId: CityId;
  districtId: DistrictId;
  streetLabel: string; // fictional street name
  price: number; // TWD total for sale, TWD per month for rent
  areaPing: number;
  bedrooms: number;
  livingRooms: number;
  bathrooms: number;
  floor: number;
  totalFloors: number;
  buildingAgeYears: number;
  hasParking: boolean;
  images: string[];
  agentId: string;
  featured: boolean;
  listedAt: string; // ISO date, used for 最新 sorting
  description: string;
  // Optional detail-only fields; never substitute these for search price/area/date.
  mainBuildingAreaPing?: number | null;
  accessoryBuildingAreaPing?: number | null;
  sharedAreaPing?: number | null;
  landAreaPing?: number | null;
  buildingStructure?: string | null;
  registeredUsage?: string | null;
  managementFeeTwd?: number | null;
  managementFeeFrequency?: "monthly" | "quarterly" | "yearly" | "per_ping_monthly" | null;
  managementFeeIncludedInRent?: boolean | null;
  parkingType?: string | null;
  parkingSpaces?: number | null;
  parkingPriceIncluded?: boolean | null;
  facilities?: string[] | null;
  features?: string[] | null;
  communityName?: string | null;
  updatedAt?: string | null;
}

export type SortOption = "latest" | "price_asc" | "price_desc" | "area_desc";

export interface ListingFilters {
  transactionType?: TransactionType | undefined;
  districtId?: DistrictId | undefined;
  propertyType?: PropertyType | undefined;
  minPrice?: number | undefined; // TWD
  maxPrice?: number | undefined; // TWD
  minArea?: number | undefined; // 坪
  maxArea?: number | undefined; // 坪
  minBedrooms?: number | undefined;
  keyword?: string | undefined;
  featuredOnly?: boolean | undefined;
  sort?: SortOption | undefined;
  limit?: number | undefined;
}
