import {
  ADMINISTRATIVE_CITIES,
  districtsForCity,
  isRegisteredArea,
} from "@/data/administrative-areas";
import { DISTRICTS } from "@/data/districts";

export function normalizeCity(city: string): string {
  const trimmed = city.trim();
  const candidate = trimmed.replace(/^臺/, "台");
  return ADMINISTRATIVE_CITIES.includes(candidate) ? candidate : trimmed;
}

export function citySearchValues(city: string): string[] {
  const normalized = normalizeCity(city);
  return normalized.startsWith("台") ? [normalized, normalized.replace(/^台/, "臺")] : [normalized];
}

export function normalizeDistrict(district: string): string {
  return district.trim().replace(/台/g, "臺");
}

export function districtSearchValues(district: string): string[] {
  const canonical = normalizeDistrict(district);
  return canonical.includes("臺") ? [canonical, canonical.replace(/臺/g, "台")] : [canonical];
}

export function isValidSearchLocation(city?: string, district?: string): boolean {
  const normalized = city ? normalizeCity(city) : undefined;
  if (normalized && !ADMINISTRATIVE_CITIES.includes(normalized)) return false;
  if (!district) return true;
  const legacy = DISTRICTS.find((entry) => entry.id === district);
  if (legacy) return !normalized || normalized === "台中市";
  const name = normalizeDistrict(district);
  return normalized
    ? isRegisteredArea(normalized, name)
    : ADMINISTRATIVE_CITIES.some((entry) => districtsForCity(entry).includes(name));
}
