import { calculateMortgage, type MortgageInput } from "@/lib/mortgage";
import { report } from "@/lib/listing-completeness";
import { splitDetails } from "@/lib/listing-area";
import type { PublicListing } from "@/lib/public-listings";
import { z } from "zod";

const money = z.number().finite().nonnegative().max(1e10);
const item = z.object({ label: z.string().trim().min(1).max(40), amount: money }).strict();
export const budgetSchema = z
  .object({
    totalBudget: money,
    cashAvailable: money,
    monthlyLimit: money,
    emergencyReserve: money,
    price: money.positive(),
    downPayment: money,
    annualRate: z.number().finite().min(0).max(100),
    years: z.number().int().min(1).max(50),
    graceMonths: z.number().int().min(0).max(599),
    method: z.enum(["annuity", "principal"]),
    monthly: z.array(item).max(20),
    upfront: z.array(item).max(20),
  })
  .strict()
  .refine((v) => v.downPayment <= v.price && v.graceMonths < v.years * 12, "貸款條件不正確");
export type Budget = z.infer<typeof budgetSchema>;
export const emptyBudget = (): Budget => ({
  totalBudget: 0,
  cashAvailable: 0,
  monthlyLimit: 0,
  emergencyReserve: 0,
  price: 10000000,
  downPayment: 2000000,
  annualRate: 2.5,
  years: 30,
  graceMonths: 0,
  method: "annuity",
  monthly: [],
  upfront: [],
});
const sum = (items: readonly { amount: number }[]) => items.reduce((a, x) => a + x.amount, 0);
export function estimateBudget(raw: Budget) {
  const v = budgetSchema.parse(raw);
  const loan = calculateMortgage(v);
  const extraMonthly = sum(v.monthly);
  const upfront = sum(v.upfront);
  const peak = Math.max(...loan.schedule.map((x) => x.payment)) + extraMonthly;
  return {
    loan: loan.loan,
    monthly: loan.firstPayment + extraMonthly,
    graceMonthly: v.graceMonths > 0 ? loan.gracePayment + extraMonthly : null,
    peakMonthly: peak,
    totalInterest: loan.totalInterest,
    initialCash: v.downPayment + upfront,
    reserveAfter: v.cashAvailable - v.downPayment - upfront,
    budgetGap: v.totalBudget - v.price - upfront,
    cashGap: v.cashAvailable - v.downPayment - upfront - v.emergencyReserve,
    monthlyGap: v.monthlyLimit - peak,
    enteredMonthlyCosts: extraMonthly,
    enteredUpfrontCosts: upfront,
  };
}
export function loanScenarios(
  raw: Budget,
  alternatives: Partial<
    Pick<MortgageInput, "downPayment" | "annualRate" | "years" | "graceMonths" | "method">
  >[],
) {
  return [raw, ...alternatives.slice(0, 3).map((a) => ({ ...raw, ...a }))].map(estimateBudget);
}
export type CompareWeights = {
  price: number;
  area: number;
  unitPrice: number;
  age: number;
  monthly: number;
  disclosure: number;
};
export const defaultWeights: CompareWeights = {
  price: 4,
  area: 3,
  unitPrice: 3,
  age: 2,
  monthly: 4,
  disclosure: 3,
};
export const compareLabels = {
  price: "總價",
  area: "總坪數",
  unitPrice: "每坪價格（總價／總坪數，未分拆車位）",
  age: "屋齡",
  monthly: "每月持有支出估算",
  disclosure: "資訊揭露比例",
} as const;
export type CompareKey = keyof CompareWeights;
export const compareKeys = Object.keys(compareLabels) as CompareKey[];
const weightSchema = z
  .object({
    price: z.number().min(0).max(5),
    area: z.number().min(0).max(5),
    unitPrice: z.number().min(0).max(5),
    age: z.number().min(0).max(5),
    monthly: z.number().min(0).max(5),
    disclosure: z.number().min(0).max(5),
  })
  .strict();
export type HoldingAssumption = {
  loanRatio: number;
  annualRate: number;
  years: number;
  graceMonths: number;
  otherMonthly: number | null;
};
const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
export function compareFacts(l: PublicListing, holding?: HoldingAssumption) {
  const disclosure = report(l);
  const extra = splitDetails(l.description ?? "").extras;
  const fee =
    disclosure.rows.find((r) => r.label === "管理費")?.answered && extra.fee !== ""
      ? number(Number(extra.fee))
      : null;
  const price = number(l.price_twd),
    area = number(l.area_ping);
  let monthly: null | number = null;
  // Only include a total when management fee and all buyer-entered recurring estimates are known.
  if (
    holding &&
    price !== null &&
    price > 0 &&
    fee !== null &&
    holding.otherMonthly !== null &&
    Number.isFinite(holding.otherMonthly) &&
    holding.otherMonthly >= 0 &&
    Number.isFinite(holding.loanRatio) &&
    holding.loanRatio >= 0 &&
    holding.loanRatio <= 1
  ) {
    try {
      const loan = calculateMortgage({
        price,
        downPayment: price * (1 - holding.loanRatio),
        annualRate: holding.annualRate,
        years: holding.years,
        graceMonths: holding.graceMonths,
        method: "annuity",
      });
      monthly = loan.firstPayment + fee + holding.otherMonthly;
    } catch {
      /* Not an estimate with invalid assumptions. */
    }
  }
  return {
    price,
    area,
    unitPrice: price !== null && area !== null && area > 0 ? price / area : null,
    age: number(l.building_age_years),
    monthly,
    disclosure: disclosure.percent,
    floor: l.floor ?? null,
    totalFloors: l.total_floors ?? null,
    parking: l.has_parking ?? null,
    fee,
    unknown: disclosure.missing.map((r) => r.label),
  };
}
export function compareListings(
  rows: PublicListing[],
  weights: CompareWeights,
  holding?: HoldingAssumption,
) {
  const selected = rows.filter(
    (r, i) => rows.findIndex((x) => x.id === r.id) === i && r.transaction_type === "sale",
  );
  if (selected.length < 2 || selected.length > 4)
    throw new Error("請選擇 2 至 4 件不同的公開出售物件");
  const w = weightSchema.parse(weights);
  const facts = selected.map((listing) => ({ listing, facts: compareFacts(listing, holding) }));
  // Same denominator for every property: only score dimensions with values for every selected listing.
  const available = compareKeys.filter((k) => w[k] > 0 && facts.every((r) => r.facts[k] !== null));
  const totalWeight = available.reduce((a, k) => a + w[k], 0);
  return facts.map((r) => {
    const dimensions = available.map((k) => {
      const values = facts.map((x) => x.facts[k]!);
      const min = Math.min(...values),
        max = Math.max(...values);
      const higher = k === "area" || k === "disclosure";
      const v = r.facts[k]!;
      const normalized =
        max === min ? 1 : higher ? (v - min) / (max - min) : (max - v) / (max - min);
      return {
        key: k,
        value: v,
        min,
        max,
        weight: w[k],
        normalized,
        best: max !== min && (higher ? v === max : v === min),
        worst: max !== min && (higher ? v === min : v === max),
      };
    });
    return {
      ...r,
      dimensions,
      score: totalWeight
        ? Math.round(
            (100 * dimensions.reduce((s, d) => s + d.normalized * d.weight, 0)) / totalWeight,
          )
        : null,
      omitted: compareKeys.filter((k) => w[k] > 0 && !available.includes(k)),
      pros: dimensions.filter((d) => d.best).map((d) => compareLabels[d.key]),
      cons: dimensions.filter((d) => d.worst).map((d) => compareLabels[d.key]),
    };
  });
}
// Never accept private plan data as a share argument, and never serialize arbitrary listing description.
import { requireAd } from "@/lib/ad-credit";
export function publicCompareSummary(rows: PublicListing[]) {
  const selected = rows.filter(
    (r, i) => r.transaction_type === "sale" && rows.findIndex((x) => x.id === r.id) === i,
  );
  if (selected.length < 2 || selected.length > 4) throw new Error("請選擇 2 至 4 件物件");
  return [
    "ARELVONI 公開物件比較（不含個人資料、筆記、權重及預算）",
    ...selected.map((l) => {
      const f = compareFacts(l);
      return [
        ...requireAd(l.ad_credit),
        l.title,
        l.city + " " + l.district,
        "總價：" + (f.price ?? "未提供") + " 元",
        "總坪數：" + (f.area ?? "未提供"),
        "屋齡：" + (f.age ?? "未提供"),
        "資料揭露：" + f.disclosure + "%",
        "/property/" + l.id,
      ].join("｜");
    }),
  ].join("\n");
}
export function viewingChecklist(l: PublicListing) {
  const r = report(l);
  return [
    ...r.missing.map((d) => ({ key: d.label, category: "待確認", question: d.ask })),
    ...r.flags.map((d) => ({ key: d.label, category: "已揭露需追問", question: d.ask })),
    {
      key: "產權",
      category: "文件核對",
      question: "請核對建物與土地謄本、權利範圍、他項權利及所有權人。",
    },
    { key: "不動產說明書", category: "文件核對", question: "請經紀人提供不動產說明書並核對記載。" },
    {
      key: "車位權利",
      category: "文件核對",
      question: "確認車位數量、權利範圍、是否另計價格及管理費。",
    },
  ];
}
