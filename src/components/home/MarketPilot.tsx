import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { DistrictMap } from "./DistrictMap";
import { useEffect, useState } from "react";
import { ArrowUpRight, Map } from "lucide-react";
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

export function MarketPilot({
  initialDistrict = "西屯區",
  initialCity = "台中市",
}: {
  initialDistrict?: string;
  initialCity?: string;
}) {
  const [city, setCity] = useState(initialCity);
  const [district, choose] = useState(initialDistrict);
  const [layer, change] = useState<"sold" | "sale" | "rent">("sold");
  const [year, setYear] = useState("");
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const result = snapshot.years.find((item) => item.year === year);
  return (
    <section className="av-surface space-y-3 p-5" aria-labelledby="market-heading">
      <h2 id="market-heading" className="text-xl font-semibold">
        實價登錄成交行情
      </h2>
      <label className="flex items-center justify-between gap-3 text-sm font-semibold">
        行情縣市
        <select
          className="min-h-11 flex-1 rounded-xl border bg-background px-3 text-base"
          disabled={!hydrated}
          value={city}
          onChange={(event) => {
            const next = event.target.value;
            setCity(next);
            choose(next === "台中市" ? "西屯區" : (districtsForCity(next)[0] ?? ""));
            setYear("");
          }}
        >
          {ADMINISTRATIVE_CITIES.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <DistrictMap
        key={city}
        city={city}
        district={district}
        choose={choose}
        layer={layer}
        change={change}
        ready={hydrated}
      />
      {layer === "sold" &&
        (city !== "台中市" || district !== "西屯區" ? (
          <p role="status">
            {district}尚無已驗證的歷史成交統計，請改選台中市西屯區或查詢官方地圖。
          </p>
        ) : (
          <>
            <p className="text-sm">試辦範圍：臺中市西屯區住宅大樓（非刊登開價）</p>
            {snapshot.years.length > 1 && (
              <details className="rounded-2xl bg-secondary p-4">
                <summary className="cursor-pointer font-semibold">各成交年度每坪中位數</summary>
                <p className="my-2 text-xs text-muted-foreground">
                  僅比較同一批次的已知樣本，缺少的年份不補值，不能據此推估漲跌。
                </p>
                {snapshot.years.map((item) => (
                  <div className="mt-3" key={item.year}>
                    <p className="text-sm tabular-nums">
                      {item.year} · {item.sampleCount} 筆 · 每坪{" "}
                      {Math.round(item.medianPerPing).toLocaleString("zh-TW")} 元
                    </p>
                    <progress
                      aria-label={item.year + " 年每坪中位數"}
                      max={Math.max(...snapshot.years.map((v) => v.medianPerPing), 1)}
                      value={item.medianPerPing}
                      className="mt-1 h-2 w-full"
                    />
                  </div>
                ))}
              </details>
            )}
            <label className="block text-sm">
              成交年度
              <select
                className="mt-1 block w-full rounded border border-border p-2"
                disabled={!hydrated}
                value={year}
                onChange={(event) => setYear(event.target.value)}
              >
                <option value="">請選擇年度</option>
                {snapshot.years.map((item) => (
                  <option key={item.year} value={item.year}>
                    {item.year}
                  </option>
                ))}
              </select>
            </label>
            <div role="status" className="space-y-1 text-sm">
              {result ? (
                <div className="space-y-4 rounded-2xl bg-secondary/60 p-4">
                  <p className="text-sm text-muted-foreground">成交樣本數：{result.sampleCount}</p>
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
            <p className="text-xs text-muted-foreground">
              資料統計截止日：{snapshot.updatedAt || "尚未匯入"}。 依政府資料開放授權條款第 1
              版彙整。年度按成交日歸類，單一歷史批次，非完整年度行情。排除特殊交易及無法拆分車位的交易。
            </p>
            <a className="text-sm underline" href="https://data.gov.tw/dataset/18703">
              資料來源：內政部地政司・2025 年第三季發布之實價批次資料
            </a>
          </>
        ))}
      <div className="space-y-5 rounded-3xl bg-primary p-5 text-primary-foreground sm:p-8">
        <div className="space-y-2">
          <Map aria-hidden="true" className="size-12 text-sky" strokeWidth={1.2} />
          <p className="text-xs font-semibold tracking-[0.2em] text-sky">MARKET EXPLORER</p>
          <h3 className="text-2xl font-semibold">官方實價地圖</h3>
          <p className="max-w-lg text-sm leading-relaxed text-primary-foreground/80">
            在官方地圖定位、縮放及圈選附近成交案件。本站目前僅有區域統計，沒有可用成交座標。
          </p>
        </div>
        <a
          className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-sky px-4 py-4 font-semibold text-primary"
          href="https://lvr.land.moi.gov.tw/jsp/map.jsp"
          target="_blank"
          rel="noopener noreferrer"
        >
          開啟官方實價地圖（新分頁）
          <ArrowUpRight aria-hidden="true" className="size-5 shrink-0" />
        </a>
        <p className="text-xs text-primary-foreground/80">
          不會傳送您的物件地址或定位資料；請在官方網站自行選擇查詢位置。
        </p>
      </div>
    </section>
  );
}
