import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getData5Analytics } from "@/lib/data5/founder.functions";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";
import { taipeiDay } from "@/lib/data5/analytics";
// Separate from existing verified member/agent performance counts.
export function AnonymousAnalytics({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(7);
  const q = useQuery({
    ...publicFreshness,
    enabled: open,
    queryKey: ["data5-anonymous", userId],
    queryFn: () => getData5Analytics({ data: { expectedOwner: userId } }),
  });
  const stats = canDisplayPublicData(q) && q.data?.owner === userId ? q.data.stats : null;
  const day = taipeiDay();
  const from = new Date(day + "T00:00:00Z");
  from.setUTCDate(from.getUTCDate() - period + 1);
  const days = stats?.days.filter((d) => d.day >= from.toISOString().slice(0, 10)) ?? [];
  return (
    <section className="min-w-0 rounded-xl border p-3 space-y-3">
      <button
        className="min-h-11 font-semibold"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        匿名使用統計
      </button>
      {open && (
        <>
          <p className="text-sm">
            自願參與的瀏覽工作階段估計；跨日及多分頁可能重複。不是獨立人數或全站真實會員數。未觀測日期不填零。
          </p>
          {q.isError ? (
            <button onClick={() => void q.refetch()}>無法確認權限或讀取，重試</button>
          ) : !canDisplayPublicData(q) ? (
            <p>確認權限與資料中…</p>
          ) : !stats ? (
            <p>未啟用或資料暫不可用。</p>
          ) : (
            <>
              <p className="text-xs">
                啟用時間：
                {new Date(stats.enabledSince).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}
                ；目前只涵蓋瀏覽及搜尋，不推算註冊、預約或成交。
              </p>
              <label>
                期間{" "}
                <select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
                  <option value={1}>今日</option>
                  <option value={7}>近7天</option>
                  <option value={30}>近30天</option>
                </select>
              </label>
              <p>
                有活動紀錄 {days.length}／{period} 天，今日及啟用當日可能未完整。
              </p>
              {days.length === 0 ? (
                <p>未觀測到可用資料。</p>
              ) : (
                <div className="space-y-3">
                  {days.map((d) => (
                    <article key={d.day} className="min-w-0 rounded border p-2">
                      <h4 className="font-semibold">{d.day}</h4>
                      <p>
                        工作階段估計 {d.sessions} · 瀏覽事件 {d.views} · 搜尋事件 {d.searches}
                      </p>
                      <p className="text-xs">
                        來源（事件）：
                        {d.sources.map((s) => s.source + " " + s.count).join("、") || "資料不足"}
                      </p>
                      <p className="text-xs break-words">
                        選擇縣市（事件）：
                        {d.regions.map((r) => r.city + " " + r.count).join("、") ||
                          "資料不足／未選縣市"}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
