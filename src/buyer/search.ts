import { ADMINISTRATIVE_AREAS } from "@/data/administrative-areas";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import { report } from "@/lib/listing-completeness";
import { splitDetails } from "@/lib/listing-area";
import { questions } from "@/lib/listing-disclosure";
import type { PublicListing } from "@/lib/public-listings";
import type { SearchParams } from "@/lib/search-params";
import { z } from "zod";

export const fields = {
  city: "縣市",
  district: "行政區",
  maxPrice: "最高總價（元）",
  minPrice: "最低總價（元）",
  minArea: "最少總坪數",
  maxArea: "最多總坪數",
  beds: "至少房數",
  parking: "至少車位數",
  maxAge: "最高屋齡（年）",
  minFloor: "最低樓層",
  maxFloor: "最高樓層",
  maxFee: "管理費上限（元/月）",
  type: "建物類型",
  usage: "登記用途",
  condition: "室內屋況",
  handover: "交屋條件",
  aspect: "主要採光面",
  school: "學校步行距離上限（公尺）",
  minDisclosure: "最低資訊揭露比例（%）",
} as const;
export type Field = keyof typeof fields;
export const fieldNames = Object.keys(fields) as Field[];
const limits: Partial<Record<Field, number>> = {
  maxPrice: 1e11,
  minPrice: 1e11,
  minArea: 100000,
  maxArea: 100000,
  beds: 100,
  parking: 20,
  maxAge: 200,
  minFloor: 200,
  maxFloor: 200,
  maxFee: 999999,
  school: 100000,
  minDisclosure: 100,
};
const normalize = (s: string) => s.normalize("NFKC").replaceAll("臺", "台");
export const choices: Partial<Record<Field, readonly string[]>> = {
  city: Object.keys(ADMINISTRATIVE_AREAS),
  district: [...new Set(Object.values(ADMINISTRATIVE_AREAS).flat())],
  type: Object.keys(PROPERTY_TYPE_NAMES),
  aspect: ["東", "東南", "南", "西南", "西", "西北", "北", "東北"],
  ...Object.fromEntries(
    questions
      .filter((q) => ["usage", "condition", "handover"].includes(q.key))
      .map((q) => [q.key, q.options]),
  ),
};
export const criterionSchema = z
  .object({
    field: z.enum(fieldNames),
    value: z.union([z.number().finite(), z.string().max(40)]),
    required: z.boolean(),
    weight: z.number().int().min(1).max(5),
  })
  .strict()
  .refine(({ field, value }) => {
    const max = limits[field];
    if (max !== undefined)
      return (
        typeof value === "number" &&
        value >= 0 &&
        value <= max &&
        (field === "minArea" || field === "maxArea" || Number.isInteger(value))
      );
    return (
      typeof value === "string" && !!choices[field]?.some((c) => normalize(c) === normalize(value))
    );
  }, "無效條件");
export type Criterion = z.infer<typeof criterionSchema>;
export const criteriaSchema = z
  .array(criterionSchema)
  .max(fieldNames.length)
  .superRefine((items, ctx) => {
    const seen = new Set<Field>();
    for (const item of items) {
      if (seen.has(item.field))
        ctx.addIssue({ code: "custom", message: "重複條件：" + fields[item.field] });
      seen.add(item.field);
    }
    const find = (f: Field) => items.find((x) => x.field === f)?.value;
    const city = find("city"),
      district = find("district");
    if (
      typeof city === "string" &&
      typeof district === "string" &&
      !Object.entries(ADMINISTRATIVE_AREAS).some(
        ([c, ds]) =>
          normalize(c) === normalize(city) && ds.some((d) => normalize(d) === normalize(district)),
      )
    ) {
      ctx.addIssue({ code: "custom", message: "縣市與行政區不符" });
    }
    for (const [a, b] of [
      ["minPrice", "maxPrice"],
      ["minArea", "maxArea"],
      ["minFloor", "maxFloor"],
    ] as const) {
      const lo = find(a),
        hi = find(b);
      if (typeof lo === "number" && typeof hi === "number" && lo > hi)
        ctx.addIssue({ code: "custom", message: "上下限不符：" + fields[a] });
    }
  });
export function criterion(field: Field, value: string | number, required = true): Criterion {
  return { field, value, required, weight: 3 };
}
function number(s: string): number {
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  const digits: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    兩: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    雙: 2,
  };
  if (s === "十") return 10;
  if (s.includes("十")) {
    const [a, b] = s.split("十");
    return (a ? (digits[a] ?? NaN) : 1) * 10 + (b ? (digits[b] ?? NaN) : 0);
  }
  return digits[s] ?? NaN;
}
export function parseNaturalLanguage(input: string) {
  const text = normalize(input)
    .trim()
    .slice(0, 300)
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, "");
  const criteria: Criterion[] = [];
  const unresolved: string[] = [];
  const consumed: string[] = [];
  const add = (field: Field, value: string | number, required = true) => {
    const item = criterion(field, value, required);
    if (!criterionSchema.safeParse(item).success) {
      unresolved.push("無法確認：" + fields[field]);
      return;
    }
    if (criteria.some((v) => v.field === field && v.value !== value)) {
      unresolved.push("條件矛盾：" + fields[field]);
      return;
    }
    if (!criteria.some((v) => v.field === field)) criteria.push(item);
  };
  // Prefer full place names, then unique shorthand. Never infer ambiguous districts.
  const cities = Object.keys(ADMINISTRATIVE_AREAS).filter((c) => text.includes(normalize(c)));
  const city = cities.length === 1 ? cities[0] : undefined;
  if (cities.length > 1) unresolved.push("多個縣市，請手動選擇");
  if (city) {
    add("city", city);
    consumed.push(normalize(city));
  }
  const all = Object.entries(ADMINISTRATIVE_AREAS).flatMap(([c, ds]) =>
    ds.map((d) => ({ c, d, full: normalize(d), short: normalize(d).replace(/[區市鎮鄉]$/, "") })),
  );
  const residual = city ? text.replace(normalize(city), "") : text;
  const found =
    cities.length > 1
      ? []
      : all.filter(
          (d) =>
            (!city || d.c === city) &&
            (residual.includes(d.full) || (d.short.length >= 2 && residual.includes(d.short))),
        );
  const longest = Math.max(
    0,
    ...found.map((d) => (residual.includes(d.full) ? d.full.length : d.short.length)),
  );
  const matches = found.filter(
    (d) => (residual.includes(d.full) ? d.full.length : d.short.length) === longest,
  );
  if (matches.length === 1 && matches[0]) {
    const m = matches[0];
    if (!city) add("city", m.c);
    add("district", m.d);
    consumed.push(residual.includes(m.full) ? m.full : m.short);
  } else if (matches.length > 1) unresolved.push("行政區名稱不唯一，請選擇縣市及行政區");
  const matching = (re: RegExp, field: Field, convert: (s: string) => number, required = true) => {
    const m = text.match(re);
    if (m?.[1]) {
      add(field, convert(m[1]), required);
      consumed.push(m[0]);
    }
  };
  const n = "[0-9零一二兩三四五六七八九十雙]+";
  const explicitNegation =
    /(?:不要|不需|不用|無須|不必|無|沒有)\s*(?:[0-9零一二兩三四五六七八九十雙]+\s*)?(?:個|席)?車位/.test(
      text,
    );
  matching(
    /(\d+(?:\.\d+)?)\s*萬(?:元)?\s*(?:以內|以下|內|上限)/,
    "maxPrice",
    (v) => Number(v) * 10000,
  );
  matching(
    /(?:預算|總價)(?:不超過|低於|最多|上限)\s*(\d+(?:\.\d+)?)\s*萬(?:元)?/,
    "maxPrice",
    (v) => Number(v) * 10000,
  );
  matching(/(\d+(?:\.\d+)?)\s*萬(?:元)?\s*(?:以上|起)/, "minPrice", (v) => Number(v) * 10000);
  matching(new RegExp("(" + n + ")\\s*房"), "beds", number);
  if (!explicitNegation) matching(new RegExp("(" + n + ")\\s*(?:個|席)?車位"), "parking", number);
  else unresolved.push("否定車位條件請手動確認");
  if (
    !explicitNegation &&
    /有車位|需車位/.test(text) &&
    !criteria.some((c) => c.field === "parking")
  ) {
    add("parking", 1);
    consumed.push(text.match(/有車位|需車位/)![0]);
  }
  matching(/(\d+(?:\.\d+)?)\s*坪\s*(?:以上|起)/, "minArea", Number);
  matching(/(\d+(?:\.\d+)?)\s*坪\s*(?:以內|以下|內)/, "maxArea", Number);
  matching(/(?:屋齡)?\s*(\d+)\s*年\s*(?:以內|以下|內)/, "maxAge", Number);
  matching(/(\d+)\s*樓\s*(?:以上|起)/, "minFloor", Number);
  matching(/(\d+)\s*樓\s*(?:以下|以內)/, "maxFloor", Number);
  matching(/管理費\s*(\d+)\s*(?:元)?\s*(?:以下|以內)/, "maxFee", Number);
  const school = text.match(/(?:附近(?:有)?學校|鄰近學校|近學校)/);
  if (school) {
    add("school", 1000, false);
    consumed.push(school[0]);
    unresolved.push("學校暫用刊登者揭露步行 1 公里作偏好，可修改");
  }
  for (const [k, label] of Object.entries(PROPERTY_TYPE_NAMES)) {
    if (text.includes(label)) {
      add("type", k);
      consumed.push(label);
    }
  }
  let remaining = text;
  for (const part of consumed.sort((a, b) => b.length - a.length))
    remaining = remaining.replace(part, "");
  remaining = remaining.replace(/[，、。；,;\s]/g, "");
  if (remaining) unresolved.push("尚未解析：「" + remaining + "」；請手動補充，不會當做搜尋條件");
  if (!text) unresolved.push("請輸入條件或手動新增");
  return { criteria, unresolved };
}
export type Truth = "match" | "miss" | "unknown";
const knownNumber = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const atLeast = (v: unknown, n: number): Truth => {
  const x = knownNumber(v);
  return x === null ? "unknown" : x >= n ? "match" : "miss";
};
const atMost = (v: unknown, n: number): Truth => {
  const x = knownNumber(v);
  return x === null ? "unknown" : x <= n ? "match" : "miss";
};
const same = (v: unknown, n: string): Truth =>
  typeof v !== "string" || !v || ["待確認", "不適用"].includes(v)
    ? "unknown"
    : normalize(v) === normalize(n)
      ? "match"
      : "miss";
export function assess(listing: PublicListing, c: Criterion): Truth {
  const { extras } = splitDetails(listing.description ?? "");
  const declared = report(listing, extras);
  const value = Number(c.value);
  switch (c.field) {
    case "city":
    case "district":
      return same(listing[c.field], String(c.value));
    case "maxPrice":
      return atMost(listing.price_twd, value);
    case "minPrice":
      return atLeast(listing.price_twd, value);
    case "minArea":
      return atLeast(listing.area_ping, value);
    case "maxArea":
      return atMost(listing.area_ping, value);
    case "beds":
      return atLeast(listing.bedrooms, value);
    case "parking":
      if (value === 0) return "match";
      return listing.has_parking === false
        ? atLeast(0, value)
        : listing.has_parking === true && value <= 1
          ? "match"
          : "unknown";
    case "maxAge":
      return atMost(listing.building_age_years, value);
    case "minFloor":
      return atLeast(listing.floor, value);
    case "maxFloor":
      return atMost(listing.floor, value);
    case "maxFee":
      return atMost(
        declared.rows.find((r) => r.label === "管理費")?.answered && extras.fee !== ""
          ? Number(extras.fee)
          : null,
        value,
      );
    case "type":
      return same(listing.property_type, String(c.value));
    case "usage":
    case "condition":
    case "handover": {
      const q = questions.find((q) => q.key === c.field);
      return q && declared.rows.find((r) => r.label === q.label)?.answered
        ? same(extras.answers?.[q.key], String(c.value))
        : "unknown";
    }
    case "aspect":
      return declared.rows.find((r) => r.label === "主要採光面")?.answered
        ? same(extras.aspect, String(c.value))
        : "unknown";
    case "school": {
      if (extras.evidence?.["周邊路程"]?.source === "尚待查證") return "unknown";
      const distances = extras.stops
        .filter((s) => s.kind === "學校" && /^\d+$/.test(s.walk))
        .map((s) => Number(s.walk));
      return distances.length ? atMost(Math.min(...distances), value) : "unknown";
    }
    case "minDisclosure":
      return atLeast(declared.percent, value);
  }
}
export function rankListings(listings: readonly PublicListing[], raw: Criterion[]) {
  const criteria = criteriaSchema.parse(raw);
  const ranked = listings
    .filter((l) => l.transaction_type === "sale")
    .map((listing) => {
      const reasons = criteria.map((c) => ({ criterion: c, state: assess(listing, c) }));
      const weights = reasons.filter((r) => !r.criterion.required);
      const total = weights.reduce((s, r) => s + r.criterion.weight, 0);
      const matched = weights
        .filter((r) => r.state === "match")
        .reduce((s, r) => s + r.criterion.weight, 0);
      const unknown = weights
        .filter((r) => r.state === "unknown")
        .reduce((s, r) => s + r.criterion.weight, 0);
      return {
        listing,
        reasons,
        eligible: reasons.every((r) => !r.criterion.required || r.state === "match"),
        potential: reasons.every((r) => !r.criterion.required || r.state !== "miss"),
        score: total ? Math.round((matched * 100) / total) : null,
        unknownWeight: unknown,
      };
    });
  const order = (a: (typeof ranked)[number], b: (typeof ranked)[number]) =>
    (b.score ?? 0) - (a.score ?? 0) ||
    a.unknownWeight - b.unknownWeight ||
    a.listing.id.localeCompare(b.listing.id);
  return {
    matches: ranked.filter((r) => r.eligible).sort(order),
    needsConfirmation: ranked.filter((r) => !r.eligible && r.potential).sort(order),
    relaxations: criteria
      .filter((c) => c.required)
      .map((c) => ({
        criterion: c,
        count: ranked.filter((r) =>
          r.reasons.every(
            (x) => x.criterion.field === c.field || !x.criterion.required || x.state === "match",
          ),
        ).length,
      }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count),
  };
}
// Only push supported hard filters to the established public API. Unknown or relaxed filters are not silently dropped.
export function baseSearch(criteria: Criterion[]): SearchParams {
  const out: SearchParams = {};
  for (const c of criteriaSchema.parse(criteria)) {
    if (!c.required) continue;
    switch (c.field) {
      case "city":
      case "district":
        out[c.field] = String(c.value);
        break;
      case "type":
        out.type = String(c.value);
        break;
      // Keep price/area/bed filters in ranking so local alternatives can be shown.
      default:
        break;
    }
  }
  return out;
}
export function criterionLabel(c: Criterion) {
  return (
    fields[c.field] +
    "：" +
    (c.field === "type"
      ? (PROPERTY_TYPE_NAMES[c.value as keyof typeof PROPERTY_TYPE_NAMES] ?? c.value)
      : c.value)
  );
}
