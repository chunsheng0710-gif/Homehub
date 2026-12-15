export function normalizeCity(city: string): string {
  const trimmed = city.trim();
  return trimmed === "臺中市" ? "台中市" : trimmed;
}

export function citySearchValues(city: string): string[] {
  const normalized = normalizeCity(city);
  return normalized === "台中市" ? ["台中市", "臺中市"] : [normalized];
}
