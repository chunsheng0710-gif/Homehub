import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import lock from "@/data/history-lock.json";
import { normalizeCity, normalizeDistrict } from "@/lib/location";
import { historyQuery } from "@/lib/history-query";
export function DistrictSales({ city, district }: { city: string; district: string }) {
  const c = normalizeCity(city),
    d = normalizeDistrict(district);
  const [kind, select] = useState("");
  const [year, setYear] = useState(lock.cutoff.slice(0, 4));
  const result = useQuery({ ...historyQuery(c), enabled: !!kind });
  const cityOnly = ["新竹市", "嘉義市"].includes(c);
  const stats = result.data?.[cityOnly ? "*" : d]?.[kind]?.[year];
  const target = "/?" + new URLSearchParams({ view: "market", city: c, district: d }).toString();
  return (
    <section className="av-surface space-y-3 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">{cityOnly ? c + "全市" : d} · 區域成交參考</h2>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label>
          成交建物類型
          <select
            className="mt-1 min-h-11 w-full rounded-xl border bg-background p-2"
            value={kind}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">請選擇</option>
            {lock.types.slice(1).map((v, i) => (
              <option value={i + 1} key={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          成交年度
          <select
            className="mt-1 min-h-11 w-full rounded-xl border bg-background p-2"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          >
            {Array.from({ length: Number(lock.cutoff.slice(0, 4)) - 2011 }, (_, i) => (
              <option key={i}>{Number(lock.cutoff.slice(0, 4)) - i}</option>
            ))}
          </select>
        </label>
      </div>
      <div role="status">
        {!kind ? (
          "選擇相同建物類型，查看歷年買賣成交統計。"
        ) : result.isPending ? (
          "讀取成交樣本中…"
        ) : result.isError ? (
          <button type="button" onClick={() => void result.refetch()}>
            讀取失敗，點此重試
          </button>
        ) : stats && stats[0] >= lock.minimum ? (
          <div className="rounded-2xl bg-secondary p-4">
            <b className="text-xl">{(stats[1] / 10000).toFixed(2)} 萬／坪</b>
            <p>
              每坪中位數 · {stats[0]} 筆 · 總價中位數 {(stats[3] / 10000).toLocaleString("zh-TW")}{" "}
              萬元
            </p>
          </div>
        ) : (
          "無資料或樣本未滿 " + lock.minimum + " 筆，無法比較。"
        )}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        內政部實價登錄 · {year} 年
        {year === "2012"
          ? "（部分年度）"
          : year === lock.cutoff.slice(0, 4)
            ? "（截至 " + lock.cutoff + "）"
            : ""}{" "}
        · 資料取得 {lock.retrieved}
        。僅供區域比較，無逐筆日期或與本物件的距離。非租金、開價或個別估價。
      </p>
      <a href={target} className="inline-flex min-h-11 items-center font-semibold underline">
        查看{d}行情地圖 →
      </a>
    </section>
  );
}
