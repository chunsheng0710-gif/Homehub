export function mapFrame(key: unknown, area: string, satellite: boolean, kind: string) {
  if (typeof key !== "string" || !/^AIza[\w-]{35}$/.test(key) || !area) return "";
  const args = new URLSearchParams({
    key,
    q: kind ? area + " 附近的" + kind : area,
    language: "zh-TW",
    region: "TW",
    maptype: satellite ? "satellite" : "roadmap",
  });
  return "https://www.google.com/maps/embed/v1/" + (kind ? "search" : "place") + "?" + args;
}
export const embedKey = import.meta.env["VITE_GOOGLE_MAPS_EMBED_KEY"];
