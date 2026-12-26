import { useEffect, useState } from "react";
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

export function MarketPilot() {
  const [year, setYear] = useState("");
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const result = snapshot.years.find((item) => item.year === year);
  return (
    <section className="av-surface space-y-3 p-5" aria-labelledby="market-heading">
      <h2 id="market-heading" className="text-xl font-semibold">
        實價登錄成交行情
      </h2>
      <p className="text-sm">試辦範圍：臺中市西屯區住宅大樓（非刊登開價）</p>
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
          <>
            <p>成交樣本數：{result.sampleCount}</p>
            <p>每坪加權均價：{Math.round(result.weightedMeanPerPing).toLocaleString()} 元</p>
            <p>每坪中位數：{Math.round(result.medianPerPing).toLocaleString()} 元</p>
          </>
        ) : (
          <p>{snapshot.years.length ? "請選擇年度" : "尚無可公開的成交行情資料"}</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        資料統計截止日：{snapshot.updatedAt || "尚未匯入"}。
        單一歷史批次，非完整年度行情。排除特殊交易及無法拆分車位的交易。
      </p>
      <a className="text-sm underline" href="https://data.gov.tw/dataset/77051">
        資料來源：內政部實價登錄公開資料
      </a>
    </section>
  );
}
