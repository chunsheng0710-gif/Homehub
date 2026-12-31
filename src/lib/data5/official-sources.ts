import { isRegisteredArea } from "@/data/administrative-areas";
// Links for manual checks, not adverse-property flags. No negative inference from missing results.
export const OFFICIAL_CHECKS = [
  {
    label: "使用執照存根",
    provider: "全國建築管理資料查詢（各縣市）",
    url: "https://building-apply.publicwork.ntpc.gov.tw/opendata/OpenDataSearch.do",
    mode: "official-link",
  },
  {
    label: "台北市海砂屋列管清冊（僅台北市）",
    provider: "臺北市建築管理工程處",
    url: "https://data.gov.tw/dataset/128196",
    mode: "official-link",
    coverage: "台北市",
  },
  {
    label: "土地使用分區",
    provider: "內政部不動產資訊平台",
    url: "https://pip.moi.gov.tw/V3/Z/SCRZ0206.aspx",
    mode: "official-link",
  },
  {
    label: "國土規劃及圖資",
    provider: "內政部國土管理署",
    url: "https://ngis.nlma.gov.tw/TCDNewHomeA.aspx",
    mode: "official-link",
  },
  {
    label: "輻射屋查詢",
    provider: "核能安全委員會",
    url: "https://www.nusc.gov.tw/輻射防護/輻防查詢服務/輻射屋查詢--4_32_2620.html",
    mode: "official-link",
  },
  {
    label: "建築物公共安全列管查詢",
    provider: "內政部國土管理署",
    url: "https://building.nlma.gov.tw/login/select/DECBM030",
    mode: "official-link-requires-access",
  },
  {
    label: "公共設施與其他公開資料",
    provider: "政府資料開放平台",
    url: "https://data.gov.tw/",
    mode: "official-link",
  },
] as const;

export type CommunityCandidate = {
  name: string;
  city: string;
  district: string;
  sourceUrl: string;
  sourceDate: string;
  authorization: "verified" | "pending";
  location: { latitude: number; longitude: number; accuracyMeters: number } | null;
};
// No named community or geocode is generated from listing copy. Promotion needs separate
// documentary review; a candidate is never a verified building-risk or amenity assessment.

// Review-only metadata; actual name, source and authorization must be entered by a reviewer.
export function validCommunityCandidate(candidate: CommunityCandidate) {
  if (
    !candidate.name.trim() ||
    candidate.name.length > 80 ||
    !isRegisteredArea(candidate.city, candidate.district) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(candidate.sourceDate)
  )
    return false;
  const date = new Date(candidate.sourceDate);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== candidate.sourceDate)
    return false;
  try {
    const url = new URL(candidate.sourceUrl);
    if (url.protocol !== "https:" || url.username || url.password) return false;
  } catch {
    return false;
  }
  const loc = candidate.location;
  return (
    !loc ||
    (Number.isFinite(loc.latitude) &&
      Number.isFinite(loc.longitude) &&
      loc.latitude >= 20 &&
      loc.latitude <= 27 &&
      loc.longitude >= 117 &&
      loc.longitude <= 124 &&
      Number.isFinite(loc.accuracyMeters) &&
      loc.accuracyMeters >= 100 &&
      loc.accuracyMeters <= 5000)
  );
}
