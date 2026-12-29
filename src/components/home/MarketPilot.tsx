import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { useEffect, useState, useRef } from "react";
import { useLocation } from "@tanstack/react-router";
import { ArrowLeft, ChevronUp, ChevronDown, List, Search, X } from "lucide-react";
import { DistrictMap } from "./DistrictMap";
import "./atlas.css";
import { PublicListingGrid } from "@/components/listings/PublicListingGrid";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { publicSearchQuery, canDisplayPublicData } from "@/lib/public-cache";
import { formatPrice } from "@/lib/format";
const layers = [
  ["sold", "歷史成交"],
  ["sale", "出售開價"],
  ["rent", "月租開價"],
] as const;
const button =
  "min-h-11 rounded-xl px-3 text-sm font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50";
type Layer = (typeof layers)[number][0];

import data from "@/data/market-pilot.json";

const snapshot = data as {
  updatedAt: string;
  years: {
    year: string;
    sampleCount: number;
    weightedMeanPerPing: number;
    medianPerPing: number;
  }[];
};

const latest = snapshot.years.at(-1)?.year ?? "";
type View = {
  city: string;
  district: string;
  year: string;
  layer: Layer;
  zoom: number;
  x: number;
  y: number;
  sheet: number;
};
const recent = new Map<string, View>();
const centered = { x: 0, y: 0, zoom: 1 };
export function MarketPilot({
  initialDistrict = "西屯區",
  initialCity = "台中市",
}: {
  initialDistrict?: string;
  initialCity?: string;
}) {
  const entry = useLocation({ select: (l) => l.state.__TSR_key ?? l.href });
  const [v, set] = useState<View>({
    city: initialCity,
    district: initialDistrict,
    layer: "sold",
    year: latest,
    sheet: 1,
    ...centered,
  });
  const [ready, start] = useState(false);
  const [list, show] = useState(false);
  const [keyword, type] = useState("");
  const gesture = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const { city, district, layer, year, sheet } = v;
  const matches = city === "台中市" && district === "西屯區";
  const result =
    matches && layer === "sold" ? snapshot.years.find((r) => r.year === year) : undefined;
  function update(change: Partial<View>) {
    set((prev) => ({ ...prev, ...change }));
  }
  useEffect(() => {
    const saved = recent.get(entry);
    if (saved) set(saved);
    start(true);
  }, [entry]);
  useEffect(() => {
    if (!ready) return;
    recent.set(entry, v);
    if (recent.size > 16) recent.delete(recent.keys().next().value ?? "");
  }, [ready, v, entry]);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [district, city, layer, sheet]);
  function pick(name: string, next = city) {
    update({
      ...centered,
      city: next,
      district: name,
      sheet: 1,
      ...(next === city ? {} : { year: latest }),
    });
    show(false);
    type("");
  }
  function open() {
    update({ sheet: 2 });
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }
  const price = result ? (result.medianPerPing / 10000).toFixed(2) : "";
  const query = keyword.trim().replaceAll("臺", "台");
  return (
    <section className="atlas" aria-labelledby="market-heading">
      <div className="at-head">
        <a href="/" aria-label="← 返回首頁">
          <ArrowLeft size={20} />
        </a>
        <div>
          <span>ARELVONI</span>
          <h2 id="market-heading">實價登錄成交行情</h2>
        </div>
        <button
          aria-label="行政區列表"
          aria-expanded={list}
          onClick={() => {
            show(!list);
            type("");
          }}
        >
          <Search size={19} />
          搜尋區域
        </button>
      </div>
      <div className="at-controls">
        <div className="at-locations">
          <select
            aria-label="行情縣市"
            disabled={!ready}
            value={city}
            onChange={(e) => {
              const next = e.target.value;
              pick(next === "台中市" ? "西屯區" : (districtsForCity(next)[0] ?? ""), next);
            }}
          >
            {ADMINISTRATIVE_CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label="行情行政區"
            disabled={!ready}
            value={district}
            onChange={(e) => pick(e.target.value)}
          >
            {districtsForCity(city).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          {layer === "sold" && matches && (
            <select
              aria-label="成交年度"
              disabled={!ready}
              value={year}
              onChange={(e) => update({ year: e.target.value, sheet: 1 })}
            >
              <option value="">請選擇年度</option>
              {snapshot.years.map((y) => (
                <option key={y.year} value={y.year}>
                  {y.year} 年
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="at-layers" role="group" aria-label="行情類型">
          {layers.map(([key, label]) => (
            <button
              key={key}
              disabled={!ready}
              aria-pressed={layer === key}
              onClick={() => update({ layer: key, sheet: 1 })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {list && (
        <div
          className="at-search"
          onKeyDown={(e) => {
            if (e.key === "Escape") show(false);
          }}
        >
          <div>
            <List size={19} />
            <input
              aria-label="搜尋縣市或行政區"
              placeholder="輸入縣市或行政區"
              value={keyword}
              onChange={(e) => type(e.target.value)}
            />
            <button aria-label="關閉搜尋" onClick={() => show(false)}>
              <X />
            </button>
          </div>
          {(query ? ADMINISTRATIVE_CITIES : [city]).map((c) => {
            const items = districtsForCity(c).filter((d) => (c + d).includes(query));
            return items.length ? (
              <section key={c}>
                <h3>{c}</h3>
                {items.map((n) => (
                  <button
                    key={n}
                    aria-pressed={c === city && n === district}
                    onClick={() => pick(n, c)}
                  >
                    {n}
                  </button>
                ))}
              </section>
            ) : null;
          })}
          <p>找不到相符的行政區</p>
        </div>
      )}
      <DistrictMap
        key={city}
        city={city}
        district={district}
        choose={pick}
        view={v}
        update={update}
        price={price}
        open={open}
      />
      <div
        ref={panel}
        tabIndex={-1}
        className="at-panel"
        data-stage={sheet}
        aria-label="區域行情面板"
        role="group"
        onKeyDown={(e) => {
          if (e.key === "Escape") update({ sheet: 0 });
        }}
      >
        <div
          className="at-grip"
          onPointerDown={(e) => {
            if (!e.isPrimary) return;
            gesture.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerCancel={() => (gesture.current = null)}
          onPointerUp={(e) => {
            if (gesture.current === null) return;
            const distance = gesture.current - e.clientY;
            gesture.current = null;
            if (Math.abs(distance) > 24)
              update({ sheet: Math.max(0, Math.min(2, sheet + Math.sign(distance))) });
          }}
        >
          <span />
          <b>
            {district} · {layers.find((l) => l[0] === layer)?.[1]}
          </b>
        </div>
        <div className="at-actions">
          {sheet > 0 && (
            <button aria-label="收合一層" onClick={() => update({ sheet: sheet - 1 })}>
              <ChevronDown />
            </button>
          )}
          {sheet < 2 && (
            <button aria-label="展開一層" onClick={() => update({ sheet: sheet + 1 })}>
              <ChevronUp />
            </button>
          )}
        </div>
        <div className="at-scroll" ref={scroll} inert={sheet === 0}>
          {layer !== "sold" ? (
            <Offers city={city} district={district} mode={layer} />
          ) : !matches ? (
            <p role="status">
              {district}尚無已驗證的歷史成交統計，請改選台中市西屯區查看歷史樣本。
            </p>
          ) : (
            <>
              {result && (
                <button className="at-median" onClick={open}>
                  <strong>
                    {price}
                    <small> 萬 / 坪</small>
                  </strong>
                  <span>
                    {year} 年樣本 · 每坪成交中位數
                    <br />
                    西屯區住宅大樓 · {result.sampleCount} 筆 · 單一歷史批次
                  </span>
                </button>
              )}
              {result && (
                <div className="at-years">
                  <h3>各成交年度每坪中位數</h3>
                  {snapshot.years.map((r) => (
                    <button
                      key={r.year}
                      aria-pressed={year === r.year}
                      onClick={() => update({ year: r.year })}
                    >
                      {r.year}
                      <progress
                        aria-label={r.year + " 年每坪中位數"}
                        max={Math.max(...snapshot.years.map((y) => y.medianPerPing), 1)}
                        value={r.medianPerPing}
                      />
                      {(r.medianPerPing / 10000).toFixed(2)} 萬 · {r.sampleCount} 筆
                    </button>
                  ))}
                  <p>本批次未涵蓋完整年度，缺年不補值，不推估漲跌。</p>
                </div>
              )}
              <div role="status" className="space-y-1 text-sm">
                {result ? (
                  <div className="space-y-4 rounded-2xl bg-secondary/60 p-4">
                    <p className="text-sm text-muted-foreground">
                      成交樣本數：{result.sampleCount}
                    </p>
                    <div role="img" aria-label="成交單價比較圖" className="space-y-4">
                      <div>
                        <p className="font-semibold">
                          每坪加權均價：{Math.round(result.weightedMeanPerPing).toLocaleString()} 元
                        </p>
                        <svg aria-hidden="true" viewBox="0 0 100 5" className="mt-2 w-full">
                          <rect width="100" height="5" rx="2.5" className="fill-border" />
                          <rect
                            width={
                              (100 * result.weightedMeanPerPing) /
                              Math.max(result.weightedMeanPerPing, result.medianPerPing, 1)
                            }
                            height="5"
                            rx="2.5"
                            className="fill-primary"
                          />
                        </svg>
                      </div>
                      <div>
                        <p className="font-semibold">
                          每坪中位數：{Math.round(result.medianPerPing).toLocaleString()} 元
                        </p>
                        <svg aria-hidden="true" viewBox="0 0 100 5" className="mt-2 w-full">
                          <rect width="100" height="5" rx="2.5" className="fill-border" />
                          <rect
                            width={
                              (100 * result.medianPerPing) /
                              Math.max(result.weightedMeanPerPing, result.medianPerPing, 1)
                            }
                            height="5"
                            rx="2.5"
                            className="fill-sky-deep"
                          />
                        </svg>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      同一批成交資料的兩種統計指標，長條以零為起點，並非房價漲跌。
                    </p>
                  </div>
                ) : (
                  <p>{snapshot.years.length ? "請選擇年度" : "尚無可公開的成交行情資料"}</p>
                )}
              </div>
              <details className="py-3 text-sm">
                <summary>資料來源與計算方式</summary>
                <p>單價中位數取樣本排序後的中間值，偶數筆取中間兩筆平均。加權均價按面積加權。</p>
                <p className="text-xs text-muted-foreground">
                  資料統計截止日：{snapshot.updatedAt || "尚未匯入"}。 依政府資料開放授權條款第 1
                  版彙整。年度按成交日歸類，單一歷史批次，非完整年度行情。排除特殊交易及無法拆分車位的交易。
                </p>
                <a className="text-sm underline" href="https://data.gov.tw/dataset/18703">
                  資料來源：內政部地政司・2025 年第三季發布之實價批次資料
                </a>
              </details>
            </>
          )}
          <p>
            行政區統計不提供逐筆總價、成交日、格局、坪數、屋齡、樓層、車位或距離。樣本不足以比較各區熱度。
          </p>
          <details className="text-xs text-muted-foreground">
            <summary>區界來源與精度</summary>
            <p>
              區界由內政部國土測繪中心 TOWN_MOI_1140318 經{" "}
              <a
                href="https://github.com/plotdb/pdmaptw/tree/c2c91b305f8692972c674e45d8fe38c3c1768ac8"
                className="underline"
                rel="noreferrer"
              >
                pdmaptw
              </a>{" "}
              簡化轉製，依
              <a className="underline" href="https://data.gov.tw/license" rel="noreferrer">
                政府資料開放授權條款第 1 版
              </a>
              使用。僅供區域瀏覽，部分小島及內環省略。底色只代表選區，不代表價格。
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}
function Offers({
  city,
  district,
  mode,
}: {
  city: string;
  district: string;
  mode: "sale" | "rent";
}) {
  const search = { city, district };
  const query = useQuery(publicSearchQuery(search, mode));
  const label = mode === "sale" ? "出售總價" : "每月租金";
  if (query.isError)
    return (
      <p role="alert">
        暫時無法取得本站開價。
        <button type="button" className={button} onClick={() => void query.refetch()}>
          重試
        </button>
      </p>
    );
  if (!canDisplayPublicData(query) || !query.data) return <p role="status">正在確認公開刊登…</p>;
  const prices = [
    ...new Map(
      query.data.listings
        .filter(
          (l) =>
            l.transaction_type === mode &&
            l.district === district &&
            l.city?.replace(/^臺/, "台") === city &&
            l.id,
        )
        .map((l) => [l.id, l.price_twd] as const),
    ).values(),
  ].filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  return (
    <div className="space-y-2 rounded-2xl bg-secondary p-4" aria-live="polite">
      <h3 className="font-semibold">
        {district} · 本站{label}
      </h3>
      {prices.length ? (
        <>
          <p className="text-xl font-semibold text-primary">
            {formatPrice(Math.min(...prices), mode)} 至 {formatPrice(Math.max(...prices), mode)}
          </p>
          <p className="text-sm">
            最新刊登中有 {prices.length} 件有效開價（最多 20 件），非成交行情。依目前公開狀態更新。
          </p>
        </>
      ) : (
        <p>目前沒有可顯示的有效開價。</p>
      )}
      {prices.length > 0 && (
        <details>
          <summary className="cursor-pointer py-3 font-semibold">瀏覽區內刊登</summary>
          <PublicListingGrid
            tools
            listings={query.data.listings.filter(
              (l) =>
                l.city?.replace(/^臺/, "台") === city &&
                l.district === district &&
                l.transaction_type === mode &&
                typeof l.price_twd === "number" &&
                l.price_twd > 0,
            )}
          />
        </details>
      )}
      <Link
        to={mode === "sale" ? "/buy" : "/rent"}
        search={search}
        className="inline-flex min-h-11 items-center font-semibold underline"
      >
        查看{district}
        {mode === "sale" ? "出售" : "出租"}物件
      </Link>
    </div>
  );
}
