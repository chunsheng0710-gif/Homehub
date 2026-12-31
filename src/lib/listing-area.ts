import {
  validEvidence,
  evidenceLabels,
  type Evidence,
  questions,
  validAnswers,
  type Answers,
} from "./listing-disclosure";
import { isRegisteredArea } from "@/data/administrative-areas";
export const amenities = [
  "超商",
  "學校",
  "火車站",
  "捷運站",
  "公車站",
  "超市",
  "公園",
  "醫院",
  "高鐵站",
  "診所",
  "市場",
  "商圈",
] as const;
export const features = [
  "電梯",
  "陽台",
  "對外窗",
  "無障礙通道",
  "管理員",
  "垃圾集中",
  "包裹代收",
  "充電車位",
  "天然瓦斯",
  "獨立電表",
] as const;
export type Stop = { kind: (typeof amenities)[number]; name: string; walk: string; drive: string };
export type Extras = {
  answers?: Answers;
  builder?: string;
  built?: string;
  evidence?: Record<string, Evidence>;
  stops: Stop[];
  tags: string[];
  fee: string;
  aspect: string;
};
export const aspects = ["東", "東南", "南", "西南", "西", "西北", "北", "東北"];
export const blankExtras = (): Extras => ({ stops: [], tags: [], fee: "", aspect: "" });
const marker = "【物件補充｜刊登者提供】";
const number = (s: string, zero = false) =>
  s === "" || (/^\d{1,6}$/.test(s) && (zero || Number(s) > 0));
export function validStop(name: string) {
  return (
    /^[\p{Script=Han}a-zA-Z0-9（）()· -]{2,40}$/u.test(name.trim()) &&
    !/[號号室樓楼巷弄]|\d{6}|[０-９]/u.test(name)
  );
}
export function validExtras(e: Extras) {
  return (
    validAnswers(e.answers) &&
    (!e.builder ||
      (/^[一-鿿A-Za-z（）() ]{2,38}(?:公司|建設|營造)$/u.test(e.builder) &&
        !/[號室樓巷弄]/.test(e.builder))) &&
    (!e.built ||
      (/^\d{4}$/.test(e.built) &&
        Number(e.built) >= 1800 &&
        Number(e.built) <= new Date().getFullYear())) &&
    Object.entries(e.evidence ?? {}).every(([k, v]) => validEvidence(k, v)) &&
    e.stops.length <= 8 &&
    e.stops.every(
      (s) => amenities.includes(s.kind) && validStop(s.name) && number(s.walk) && number(s.drive),
    ) &&
    number(e.fee, true) &&
    (!e.aspect || aspects.includes(e.aspect)) &&
    e.tags.every((t) => features.some((f) => f === t))
  );
}
export function composeDetails(text: string, e: Extras) {
  const lines = [
    e.tags.length ? "設備：" + e.tags.join("、") : "",
    e.fee ? "每月管理費：" + e.fee + " 元" : "",
    e.aspect ? "主要採光面：" + e.aspect : "",
    ...questions.map((q) =>
      e.answers?.[q.key] ? "揭露｜" + q.label + "｜" + e.answers[q.key] : "",
    ),
    e.builder ? "建商：" + e.builder : "",
    e.built ? "完工年份：" + e.built : "",
    ...evidenceLabels.map((label) => {
      const item = e.evidence?.[label];
      return item ? ["來源", label, item.source, item.date, item.note].join("｜") : "";
    }),
    ...e.stops.map((s) =>
      [
        s.kind,
        s.name.trim(),
        s.walk ? "步行 " + s.walk + " 公尺" : "步行未提供",
        s.drive ? "開車 " + s.drive + " 公尺" : "開車未提供",
      ].join("｜"),
    ),
  ].filter(Boolean);
  return lines.length ? [text.trim(), marker, ...lines].filter(Boolean).join("\n") : text;
}
// Only parse a complete, canonical suffix. Legacy prose round-trips verbatim.
export function splitDetails(text: string) {
  const fallback = { text, extras: blankExtras() };
  const lines = text.split("\n"),
    i = lines.lastIndexOf(marker);
  if (i < 0) return fallback;
  const extras = blankExtras();
  for (const line of lines.slice(i + 1)) {
    if (line.startsWith("設備：")) extras.tags = line.slice(3).split("、");
    else if (line.startsWith("每月管理費：")) extras.fee = line.slice(6, -2);
    else if (line.startsWith("主要採光面：")) extras.aspect = line.slice(6);
    else if (line.startsWith("建商：")) extras.builder = line.slice(3);
    else if (line.startsWith("完工年份：")) extras.built = line.slice(5);
    else if (line.startsWith("來源｜")) {
      const [, label, source, date, note] = line.split("｜");
      if (
        !label ||
        !source ||
        date === undefined ||
        note === undefined ||
        !validEvidence(label, { source, date, note })
      )
        return fallback;
      extras.evidence = { ...extras.evidence, [label]: { source, date, note } };
    } else if (line.startsWith("揭露｜")) {
      const [, label, value] = line.split("｜");
      const q = questions.find((x) => x.label === label);
      if (!q || !value) return fallback;
      extras.answers = { ...extras.answers, [q.key]: value };
    } else {
      const [kind, name, walk, drive] = line.split("｜");
      const k = amenities.find((a) => a === kind);
      if (!k || !name || !walk || !drive) return fallback;
      extras.stops.push({
        kind: k,
        name,
        walk: walk.split(" ")[1] ?? "",
        drive: drive.split(" ")[1] ?? "",
      });
    }
  }
  const body = lines.slice(0, i).join("\n");
  return validExtras(extras) && composeDetails(body, extras) === text
    ? { text: body, extras }
    : fallback;
}
export function publicStreet(city: string, district: string, street: string) {
  let s = street.trim();
  for (const part of [city, district]) {
    if (!part) continue;
    while (s.replaceAll("臺", "台").startsWith(part.replaceAll("臺", "台")))
      s = s.slice(part.length).trimStart();
  }
  return s;
}
export function publicOrigin(city: string, district: string, street: string) {
  if (!isRegisteredArea(city, district)) return "";
  const s = publicStreet(city, district, street.normalize("NFKC"));
  const road =
    /^[\p{Script=Han}]{1,18}(?:街|路|大道)(?:[一二三四五六七八九十0-9]{1,3}段)?$/u.test(s) &&
    !/[號号樓楼巷弄室戶]/.test(s);
  return "台灣" + city + district + (road ? s : "");
}
export function mapSearch(origin: string, kind?: Stop["kind"]) {
  return (
    "https://www.google.com/maps/search/?" +
    new URLSearchParams({ api: "1", query: origin + (kind ? " 附近的" + kind : "") })
  );
}
export function routeLink(origin: string, name: string, mode: "walking" | "driving") {
  if (!validStop(name) || !origin) return undefined;
  return (
    "https://www.google.com/maps/dir/?" +
    new URLSearchParams({ api: "1", origin, destination: "台灣 " + name, travelmode: mode })
  );
}
