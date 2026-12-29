import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { readMetrics } from "@/lib/insights.functions";
import { privateQueryKey, assertSessionOwner } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";
export function Performance({ userId, lid }: { userId: string; lid: string | null }) {
  const [open, toggle] = useState(false);
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary className="py-3 cursor-pointer font-semibold">
        {lid ? "物件成效" : "今日營運快照"}
      </summary>
      {open && <Numbers userId={userId} lid={lid} />}
    </details>
  );
}
function Numbers({ userId, lid }: { userId: string; lid: string | null }) {
  const q = useQuery({
    ...publicFreshness,
    queryKey: [...privateQueryKey("insights", userId), lid],
    queryFn: async () => {
      const r = await readMetrics({ data: { expectedOwner: userId, lid } });
      assertSessionOwner(userId, r.owner);
      return r;
    },
  });
  if (q.isError)
    return (
      <button type="button" onClick={() => void q.refetch()}>
        無法讀取，點此重新確認權限
      </button>
    );
  if (!canDisplayPublicData(q) || !q.data) return <p>確認資料中…</p>;
  const { stats: s, overview: o } = q.data;
  const cells = s
    ? [
        ["今日瀏覽會員", s.views[29]],
        ["30 天瀏覽會員", s.views.reduce((a, b) => a + b, 0)],
        ["目前收藏人數", s.saved],
        ["累計詢問人數", s.contacts],
        ["已確認看房人數", s.bookings],
      ]
    : o
      ? [
          ["今日新增會員", o.members],
          ["今日申請且已核准", o.agents],
          ["今日新增含草稿", o.newListings],
          ["目前下架", o.offline],
        ]
      : [];
  return (
    <div className="space-y-3 rounded-xl bg-secondary p-3">
      <p className="text-sm">台灣時間 · {s?.day ?? o?.day}</p>
      <dl className="grid grid-cols-2 gap-3">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs">{label}</dt>
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {s && (
        <>
          <div className="flex gap-0.5 items-end h-16" aria-hidden>
            {s.views.map((n, i) => (
              <div
                key={i}
                className="flex-1 bg-sky-500 rounded-t"
                style={{ height: (100 * n) / Math.max(1, ...s.views) + "%" }}
              />
            ))}
          </div>
          <p className="text-xs">
            近 30 天每位會員只計目前保留的最近一次瀏覽，不含自己、訪客與已清除紀錄。由左至右至今日。
          </p>
          <details>
            <summary>逐日人數</summary>
            {s.views.map((v, i) => (
              <p key={i}>
                {i === 29 ? "今日" : 29 - i + " 天前"} · {v} 人
              </p>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
