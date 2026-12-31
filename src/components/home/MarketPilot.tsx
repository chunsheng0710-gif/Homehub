import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { useEffect, useState, useRef } from "react";
import { useLocation } from "@tanstack/react-router";
import { ArrowLeft, ChevronUp, ChevronDown, List, Search, X } from "lucide-react";
import { DistrictMap, BoundaryCredits } from "./DistrictMap";
import "./atlas.css";
import { PublicListingGrid } from "@/components/listings/PublicListingGrid";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { publicSearchQuery, canDisplayPublicData } from "@/lib/public-cache";
import { SaveSearch } from "@/components/member/SaveSearch";
import { median } from "@/lib/insights";
import { formatPrice } from "@/lib/format";
const layers = [
  ["sold", "歷史成交"],
  ["sale", "出售開價"],
  ["rent", "月租開價"],
] as const;
const button =
  "min-h-11 rounded-xl px-3 text-sm font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50";
type Layer = (typeof layers)[number][0];

import lock from "@/data/history-lock.json";
import { historyQuery, type Stats } from "@/lib/history-query";
const latest = lock.cutoff.slice(0, 4);
const years = Array.from({ length: Number(latest) - 2011 }, (_, i) => String(Number(latest) - i));
const money = (value: number) => (value / 10000).toFixed(2);
function unpack(year: string, [sampleCount, medianPerPing, weightedMeanPerPing, total]: Stats) {
  return { year, sampleCount, medianPerPing, weightedMeanPerPing, total };
}
type View = {
  city: string;
  district: string;
  year: string;
  kind: string;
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
    kind: "0",
    sheet: 1,
    ...centered,
  });
  const [ready, start] = useState(false);
  const [list, show] = useState(false);
  const [keyword, type] = useState("");
  const [peer, compare] = useState("");
  const gesture = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const { city, district, layer, year, sheet } = v;
  const kind = v.kind;
  const sales = useQuery({
    ...historyQuery(city),
    enabled: ready && layer === "sold",
  });
  const cityOnly = city === "嘉義市" || city === "新竹市";
  const zone = cityOnly ? "*" : district;
  const title = cityOnly ? city + "全市" : district;
  const rows = sales.data?.[zone]?.[kind] ?? {};
  const series = Object.entries(rows)
    .map(([y, row]) => unpack(y, row))
    .sort((a, b) => Number(b.year) - Number(a.year));
  const result = layer === "sold" ? series.find((r) => r.year === year) : undefined;
  const citySeries = sales.data?.["*"]?.[kind] ?? {};
  const average = citySeries[year];
  const districtRows = districtsForCity(city).flatMap((name) => {
    const row = sales.data?.[name]?.[kind]?.[year];
    return row ? [{ name, median: row[1], count: row[0] }] : [];
  });
  const prices: Record<string, number> = {};
  if (layer === "sold" && !cityOnly) {
    for (const name of districtsForCity(city)) {
      const point = sales.data?.[name]?.[kind]?.[year];
      if (point) prices[name] = point[1];
    }
  }
  const kindName = lock.types[Number(kind)];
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
  }, [district, city, layer, sheet, kind]);
  function pick(name: string, next = city) {
    update({
      ...centered,
      city: next,
      district: name,
      sheet: 1,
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
          {layer === "sold" && (
            <select
              aria-label="成交年度"
              disabled={!ready}
              value={year}
              onChange={(e) => update({ year: e.target.value, sheet: 1 })}
            >
              <option value="">請選擇年度</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y} 年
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
            const items = districtsForCity(c).filter((d) =>
              (c + d).replaceAll("臺", "台").includes(query),
            );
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
        price={cityOnly ? "" : price}
        prices={prices}
        period={layer === "sold" && year ? year + " · " + kindName : ""}
        kind={layer === "sold" ? kind : ""}
        setKind={(k) => update({ kind: k, sheet: 1 })}
        kinds={lock.types}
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
            {layer === "sold" ? title : district} · {layers.find((l) => l[0] === layer)?.[1]}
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
          ) : sales.isError ? (
            <div role="alert">
              行情載入失敗，請確認網路。<button onClick={() => void sales.refetch()}>重試</button>
            </div>
          ) : !sales.data ? (
            <p role="status">正在讀取{city}歷史成交…</p>
          ) : (
            <>
              {!year ? (
                <div role="status">
                  <p>請選擇年度</p>
                </div>
              ) : !result ? (
                <div role="status" className="at-gap">
                  <p>
                    {title} · {year} 年{kindName}無資料或未達 5 筆門檻。
                  </p>
                  {series[0] && (
                    <button onClick={() => update({ year: series[0]!.year })}>
                      查看 {series[0].year} 年樣本
                    </button>
                  )}
                  {kind !== "0" && (
                    <button onClick={() => update({ kind: "0" })}>查看四類合計</button>
                  )}
                </div>
              ) : null}
              {result && (
                <button className="at-median" onClick={open}>
                  <strong>
                    {price}
                    <small> 萬 / 坪</small>
                  </strong>
                  <span>
                    {year} 年{year === latest ? "截至 9/10" : year === "2012" ? "部分樣本" : ""} ·
                    每坪中位數
                    <br />
                    {title} · {result.sampleCount.toLocaleString("zh-TW")} 筆 · {kindName}
                  </span>
                </button>
              )}
              {cityOnly && (
                <p>
                  本批資料僅提供{city}全市統計，不代表{district}成交價。
                </p>
              )}
              {result && (
                <div className="at-context">
                  <div>
                    <span>總價中位數</span>
                    <strong>
                      {(result.total / 10000).toLocaleString("zh-TW", { maximumFractionDigits: 1 })}{" "}
                      萬
                    </strong>
                  </div>
                  {average && !cityOnly && (
                    <div>
                      <span>{city}每坪中位數</span>
                      <strong>{money(average[1])} 萬</strong>
                    </div>
                  )}
                </div>
              )}
              {!result && year && average && !cityOnly && (
                <p>
                  另供參考 · {city}整體每坪中位數 {money(average[1])} 萬（{average[0]} 筆），不代表
                  {district}。
                </p>
              )}
              {result && !cityOnly && districtRows.length > 1 && (
                <details
                  className="py-3"
                  onToggle={(e) => {
                    if (e.currentTarget.open && sheet < 2) update({ sheet: 2 });
                  }}
                >
                  <summary className="cursor-pointer py-3">雙區比較與追蹤</summary>
                  <label>
                    對照行政區
                    <select
                      className="block my-2 bg-background text-foreground p-3 rounded-xl"
                      value={
                        districtRows.some((r) => r.name === peer) && peer !== district ? peer : ""
                      }
                      onChange={(e) => compare(e.target.value)}
                    >
                      <option value="">請選擇</option>
                      {districtRows
                        .filter((r) => r.name !== district)
                        .map((r) => (
                          <option key={r.name}>{r.name}</option>
                        ))}
                    </select>
                  </label>
                  {peer !== district && districtRows.some((r) => r.name === peer) && (
                    <>
                      <p>
                        {year} 年 · {kindName} · 成交中位數（萬元／坪）
                      </p>
                      {districtRows
                        .filter((r) => r.name === peer || r.name === district)
                        .map((r) => (
                          <div className="my-3" key={r.name}>
                            {r.name} · {money(r.median)} 萬 · {r.count} 筆
                            <div
                              className="h-2 rounded-full bg-sky-400"
                              style={{
                                width:
                                  (100 * r.median) /
                                    Math.max(
                                      ...districtRows
                                        .filter((o) => o.name === peer || o.name === district)
                                        .map((o) => o.median),
                                      1,
                                    ) +
                                  "%",
                              }}
                            />
                          </div>
                        ))}
                    </>
                  )}
                  <p>儲存本區買屋條件後，可從會員中心回到這個區域。</p>
                  <SaveSearch key={city + district} mode="sale" search={{ city, district }} />
                </details>
              )}
              {!cityOnly && year && districtRows.length > 1 && kind !== "0" && (
                <details className="py-3">
                  <summary className="cursor-pointer">各區單價分布 · {kindName}</summary>
                  <p>
                    {city} {year} 年 · {districtRows.length} 區，每區只計 1
                    個成交單價中位數，非個案分布。內政部實價登錄截至 {lock.cutoff}，取得於{" "}
                    {lock.retrieved}。
                  </p>
                  {[0, 20, 40, 60, 80].map((min, i) => {
                    const group = districtRows.filter(
                      (r) => r.median >= min * 10000 && (i === 4 || r.median < (min + 20) * 10000),
                    );
                    return (
                      <div key={min} className="py-2 text-sm">
                        {min}
                        {i === 4 ? " 萬以上" : " 至未滿 " + (min + 20) + " 萬"}／坪 · {group.length}{" "}
                        區（{group.reduce((sum, r) => sum + r.count, 0)} 筆）
                        <progress
                          className="block w-full accent-sky-500"
                          value={group.length}
                          max={districtRows.length}
                          aria-label={min + " 萬起行政區數"}
                        />
                      </div>
                    );
                  })}
                </details>
              )}
              {!cityOnly && year && (
                <div className="at-compare">
                  {districtRows.length > 0 && (
                    <details key={city + kind + year}>
                      <summary>
                        比較{city} {districtRows.length} 個行政區
                      </summary>
                      <p>
                        {year} 年 · {kindName} · 每坪中位數
                      </p>
                      {districtRows
                        .sort((a, b) => b.median - a.median)
                        .map((r) => (
                          <button
                            key={r.name}
                            aria-pressed={r.name === district}
                            onClick={() => pick(r.name)}
                          >
                            <span>{r.name}</span>
                            <strong>{money(r.median)} 萬</strong>
                            <span>{r.count.toLocaleString("zh-TW")} 筆</span>
                          </button>
                        ))}
                    </details>
                  )}
                  {Object.keys(citySeries).length > 0 && (
                    <details key={city + kind}>
                      <summary>{city}歷年整體行情</summary>
                      <p>全縣市合計 · {kindName} · 每坪中位數</p>
                      {Object.entries(citySeries)
                        .reverse()
                        .map(([y, point]) => (
                          <button
                            key={y}
                            aria-pressed={y === year}
                            onClick={() => update({ year: y, sheet: 1 })}
                          >
                            <span>{y} 年</span>
                            <strong>{money(point[1])} 萬</strong>
                            <span>{point[0].toLocaleString("zh-TW")} 筆</span>
                          </button>
                        ))}
                    </details>
                  )}
                </div>
              )}
              {series.length > 0 && (
                <div className="at-years">
                  <h3>各成交年度每坪中位數</h3>
                  {series.map((r) => (
                    <button
                      key={r.year}
                      aria-pressed={year === r.year}
                      onClick={() => {
                        update({ year: r.year });
                        if (scroll.current) scroll.current.scrollTop = 0;
                      }}
                    >
                      {r.year}
                      <progress
                        aria-label={r.year + " 年每坪中位數"}
                        max={Math.max(...series.map((y) => y.medianPerPing), 1)}
                        value={r.medianPerPing}
                      />
                      {(r.medianPerPing / 10000).toFixed(2)} 萬 · {r.sampleCount} 筆
                    </button>
                  ))}
                  <p>按成交日分年。首尾年及延遲登記可能不完整，缺年不補值。</p>
                </div>
              )}
              <div className="space-y-1 text-sm">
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
                ) : null}
              </div>
              <details className="py-3 text-sm">
                <summary>資料來源與計算方式</summary>
                <p>單價中位數取樣本排序後的中間值，偶數筆取中間兩筆平均。加權均價按面積加權。</p>
                <p className="text-xs text-muted-foreground">
                  登記期間 2012-08-01 至 {lock.cutoff}，取得日期 {lock.retrieved}
                  。依政府資料開放授權條款第 1 版彙整 {Object.keys(lock.archives).length}{" "}
                  批買賣資料。僅納入住宅大樓、華廈、公寓與透天厝的單棟房地交易，按建物型態分類，未限定用途。排除有備註及車位無法拆分者，總價與面積均扣除已列車位。各年度各組至少
                  5 筆。
                </p>
                <a className="text-sm underline" href="https://data.gov.tw/dataset/18703">
                  資料來源：內政部地政司・歷史實價批次 101S4–115S3
                </a>
              </details>
            </>
          )}
          <p>
            行政區統計不提供逐筆總價、成交日、格局、坪數、屋齡、樓層、車位或距離。同年同類的區域顏色按每坪中位數分級，深灰藍代表無可公開的區級統計。
          </p>
          <BoundaryCredits />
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
          {prices.length >= 5 && (
            <p>本頁開價中位數 · {formatPrice(Math.round(median(prices)!), mode)}</p>
          )}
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
