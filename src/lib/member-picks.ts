type Match = { published_at: string | null; id: string; price_twd: number };
export function picks<T extends Match>(
  rows: readonly T[],
  since: string,
  favorites: readonly string[],
  mode: "latest" | "budget" | "new",
) {
  const start = Date.parse(since);
  const saved = new Set(favorites);
  const matches = rows.map((listing) => ({
    listing,
    recent: !!listing.published_at && Date.parse(listing.published_at) > start,
    saved: saved.has(listing.id),
  }));
  if (mode === "budget") matches.sort((a, b) => a.listing.price_twd - b.listing.price_twd);
  if (mode === "latest") matches.sort((a, b) => Number(a.saved) - Number(b.saved));
  return {
    recent: matches.filter((m) => m.recent).length,
    shown: matches.filter((m) => mode !== "new" || m.recent).slice(0, 5),
  };
}
export function ratio(part: number, total: number) {
  return total > 0 && part >= 0 && part <= total ? ((100 * part) / total).toFixed(1) + "%" : null;
}
