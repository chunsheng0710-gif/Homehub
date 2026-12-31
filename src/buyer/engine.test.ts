import { describe, it, expect, vi } from "vitest";
import type { PublicListing } from "@/lib/public-listings";
import { composeDetails } from "@/lib/listing-area";
import {
  parseNaturalLanguage,
  criteriaSchema,
  criterion,
  assess,
  rankListings,
  baseSearch,
} from "./search";
import {
  compareListings,
  defaultWeights,
  estimateBudget,
  emptyBudget,
  publicCompareSummary,
  viewingChecklist,
} from "./decision";
import {
  newPlan,
  newEntry,
  setEntry,
  deleteEntry,
  notificationCheck,
  planSchema,
} from "./workspace";
import { anonymousNeed, reversePreview } from "./reverse-preview";
const first = "12345678-1234-4234-8234-000000000001",
  second = "12345678-1234-4234-8234-000000000002";
const owner = "70000000-0000-4000-8000-000000000001";
const home = (o: Partial<PublicListing> = {}): PublicListing => ({
  id: first,
  ad_credit: {
    agency: "測試經紀業",
    branch: "測試分店",
    permit: "許可字第123號",
    broker: "測試員",
    cert: "合成字第345號",
    staff: "測試員",
    kind: "不動產經紀人",
    number: "合成字第345號",
    franchise: false,
  },
  title: "隔離測試物件",
  transaction_type: "sale",
  property_type: "apartment",
  city: "新竹縣",
  district: "竹北市",
  street_label: "測試路段",
  price_twd: 45000000,
  area_ping: 65.5,
  bedrooms: 4,
  living_rooms: 2,
  bathrooms: 2,
  floor: 4,
  total_floors: 12,
  building_age_years: 9,
  has_parking: true,
  description: "",
  published_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
  ...o,
});
describe("智慧解析與三態篩選", () => {
  it("竹北完整例句使用台幣、唯一行政區、雙車位未確認、學校偏好", () => {
    const r = parseNaturalLanguage("竹北四房、雙車位、5500萬以內、附近有學校");
    expect(r.criteria).toEqual(
      expect.arrayContaining([
        criterion("city", "新竹縣"),
        criterion("district", "竹北市"),
        criterion("beds", 4),
        criterion("parking", 2),
        criterion("maxPrice", 55000000),
        criterion("school", 1000, false),
      ]),
    );
    expect(assess(home(), criterion("parking", 2))).toBe("unknown");
    expect(rankListings([home()], r.criteria).matches).toHaveLength(0);
    expect(rankListings([home()], r.criteria).needsConfirmation).toHaveLength(1);
  });
  it("含千分位價金與否定車位不默默反向解讀", () => {
    const r = parseNaturalLanguage("5,500萬以內，不需要車位");
    expect(r.criteria).toContainEqual(criterion("maxPrice", 55000000));
    expect(r.criteria.some((c) => c.field === "parking")).toBe(false);
    expect(r.unresolved.length).toBeGreaterThan(0);
  });
  it("不猜中正區、不接受跨縣市行政區與反向上下限", () => {
    expect(parseNaturalLanguage("中正區三房").criteria.some((c) => c.field === "city")).toBe(false);
    expect(
      criteriaSchema.safeParse([criterion("city", "台中市"), criterion("district", "竹北市")])
        .success,
    ).toBe(false);
    expect(
      criteriaSchema.safeParse([criterion("minPrice", 200), criterion("maxPrice", 100)]).success,
    ).toBe(false);
    expect(criteriaSchema.safeParse([criterion("beds", 2), criterion("beds", 3)]).success).toBe(
      false,
    );
  });
  it("不把未知年齡、費用與採光當作零或符合", () => {
    const r = home({ building_age_years: null });
    expect(assess(r, criterion("maxAge", 10))).toBe("unknown");
    expect(assess(r, criterion("maxFee", 10000))).toBe("unknown");
    expect(assess(r, criterion("aspect", "南"))).toBe("unknown");
  });
  it("使用既有正式揭露結構而非從描述臆測", () => {
    const r = home({
      description: composeDetails("測試", {
        tags: [],
        fee: "0",
        aspect: "南",
        answers: { usage: "住家用" },
        stops: [{ kind: "學校", name: "測試國小", walk: "500", drive: "" }],
      }),
    });
    expect(assess(r, criterion("maxFee", 0))).toBe("match");
    expect(assess(r, criterion("school", 1000))).toBe("match");
    expect(assess(r, criterion("usage", "住家用"))).toBe("match");
    expect(assess(home({ description: "附近有學校" }), criterion("school", 1000))).toBe("unknown");
  });
  it("租屋不混入出售，偏好分數與未知分離，替代必要條件須明確", () => {
    const r = rankListings(
      [home(), home({ id: second, transaction_type: "rent" })],
      [criterion("maxPrice", 100), criterion("beds", 4, false)],
    );
    expect(r.matches).toHaveLength(0);
    expect(r.relaxations).toEqual([{ criterion: criterion("maxPrice", 100), count: 1 }]);
    const next = rankListings(
      [home()],
      [criterion("beds", 4, false), criterion("school", 1000, false)],
    );
    expect(next.matches[0]?.score).toBe(50);
    expect(next.matches[0]?.unknownWeight).toBe(3);
    expect(
      baseSearch([criterion("city", "新竹縣", false), criterion("type", "apartment")]),
    ).toEqual({ type: "apartment" });
  });
});
describe("決策與財務", () => {
  it("比較排除未知並使用公共分母，保留真實坪數", () => {
    const r = compareListings(
      [home(), home({ id: second, price_twd: 42000000, building_age_years: null })],
      defaultWeights,
    );
    expect(r[0]?.facts.area).toBe(65.5);
    expect(r[0]?.omitted).toContain("age");
    expect(r[1]?.omitted).toContain("age");
    expect(r[0]?.facts.monthly).toBe(null);
    expect(r[1]?.pros).toContain("總價");
  });
  it("比較限制2至4，摘要不帶任意私密內容", () => {
    expect(() => compareListings([home()], defaultWeights)).toThrow();
    const r = publicCompareSummary([
      home({ description: "不要分享這個敏感筆記" }),
      home({ id: second }),
    ]);
    expect(r).not.toContain("不要分享");
    expect(r).toContain("許可字第123號");
    expect(() => publicCompareSummary([home(), home({ id: second, ad_credit: null })])).toThrow();
    expect(r).toContain(first);
    expect(viewingChecklist(home()).map((x) => x.key)).toEqual(
      expect.arrayContaining([
        "漏水紀錄",
        "壁癌現況",
        "增建情形",
        "產權",
        "不動產說明書",
        "車位權利",
      ]),
    );
  });
  it("沿用貸款函數，寬限期、現金與預備金明確計算", () => {
    const r = estimateBudget({
      ...emptyBudget(),
      price: 12000000,
      totalBudget: 13000000,
      cashAvailable: 4000000,
      downPayment: 3000000,
      emergencyReserve: 500000,
      monthlyLimit: 60000,
      annualRate: 0,
      years: 30,
      graceMonths: 12,
      monthly: [{ label: "管理費", amount: 3000 }],
      upfront: [{ label: "裝潢", amount: 200000 }],
    });
    expect(r.initialCash).toBe(3200000);
    expect(r.cashGap).toBe(300000);
    expect(r.graceMonthly).toBe(3000);
    expect(r.monthly).toBeCloseTo(9000000 / 348 + 3000, 6);
  });
});
describe("私人計畫、通知與反向隔離", () => {
  it("筆記跟隨計畫且完整刪除物件紀錄", () => {
    const p = setEntry(newPlan("我的計畫"), { ...newEntry(first), note: "只給自己" });
    expect(planSchema.parse(p).entries[0]?.note).toBe("只給自己");
    const removed = deleteEntry(
      { ...p, compareIds: [first], lists: [{ name: "清單", ids: [first] }] },
      first,
    );
    expect(removed.entries).toEqual([]);
    expect(removed.compareIds).toEqual([]);
    expect(removed.lists[0]?.ids).toEqual([]);
    expect(planSchema.safeParse({ ...p, ownerId: owner }).success).toBe(false);
  });
  it("首輪基準、頻率限制、變價/下架/新符合及重新可見", () => {
    const p = newPlan("追蹤");
    p.notifications.enabled = true;
    p.notifications.intervalHours = 1;
    const before = { id: first, visible: true, price: 100, updatedAt: "2026-12-01" };
    const start = notificationCheck(p, [before], [first], "2026-12-01T00:00:00Z");
    expect(start.notifications.events).toHaveLength(0);
    const tooSoon = notificationCheck(
      start,
      [{ ...before, price: 80 }],
      [],
      "2026-12-01T00:30:00Z",
    );
    expect(tooSoon).toEqual(start);
    const changed = notificationCheck(
      start,
      [{ ...before, price: 80, updatedAt: "2026-12-02" }],
      [first, second],
      "2026-12-02T00:00:00Z",
    );
    expect(changed.notifications.events.map((x) => x.type)).toEqual(["price", "new"]);
    const hidden = notificationCheck(
      changed,
      [{ ...before, visible: false, price: null, updatedAt: null }],
      [],
      "2026-12-03T00:00:00Z",
    );
    expect(hidden.notifications.events[0]?.type).toBe("hidden");
    const returned = notificationCheck(hidden, [before], [first], "2026-12-04T00:00:00Z");
    expect(returned.notifications.events.some((x) => x.type === "returned")).toBe(true);
  });
  it("反向找房預設關閉，嚴格允許欄位、核准者唯讀、到期撤回", () => {
    const need = {
      city: "新竹縣",
      district: "竹北市",
      mode: "sale",
      minPrice: 0,
      maxPrice: 55000000,
      beds: 4,
      parking: true,
      days: 1,
    } as const;
    expect(anonymousNeed.safeParse({ ...need, email: "hidden@example.test" }).success).toBe(false);
    const off = reversePreview();
    off.save(owner, need, 100);
    expect(() => off.publish(owner, true, 100)).toThrow();
    const preview = reversePreview(true);
    const actor = { id: "agent", approved: true, active: true };
    preview.save(owner, need, 100);
    expect(preview.search(actor, {}, 100)).toHaveLength(0);
    preview.publish(owner, true, 100);
    const rows = preview.search(actor, { city: "新竹縣" }, 100);
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty("ownerId");
    expect(() => preview.search({ ...actor, approved: false }, {}, 100)).toThrow();
    expect(preview.search(actor, {}, 100 + 86400000)).toHaveLength(0);
    preview.withdraw(owner);
    expect(preview.search(actor, {}, 100)).toHaveLength(0);
  });
});
