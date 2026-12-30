import { ratio } from "@/lib/member-picks";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { readMetrics } from "@/lib/insights.functions";
import { privateQueryKey, assertSessionOwner } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";
export function Performance({ userId, lid }: { userId: string; lid: string | null }) {
  const [open, toggle] = useState(false);
  return (
    <div>
      <button
        className="min-h-11 py-3 cursor-pointer font-semibold"
        type="button"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {lid ? "物件成效" : "今日營運快照"}
      </button>
      {open && <Numbers userId={userId} lid={lid} />}
    </div>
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
  const { stats: s, overview: o, referral, funnel } = q.data;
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
      <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
        <span>
          最近讀取{" "}
          {new Date(q.dataUpdatedAt).toLocaleTimeString("zh-TW", { timeZone: "Asia/Taipei" })} ·
          開啟時約每 30 秒更新
        </span>
        <button
          className="min-h-11 px-3 rounded-xl bg-background"
          type="button"
          onClick={() => void q.refetch()}
        >
          立即更新統計
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs">{label}</dt>
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {referral ? (
        <section className="space-y-2">
          {referral.reason && (
            <strong>房仲標記 · {referral.reason === "sold" ? "已售" : "已租"}</strong>
          )}
          <h4 className="font-semibold">分享連結 · 近 30 天</h4>
          <p>
            自願記錄 {referral.shared} 人 · 後續詢問 {referral.inquiries} 人
          </p>
          <p className="rounded-xl bg-secondary p-3 font-semibold">
            分享後詢問比例 · {ratio(referral.inquiries, referral.shared) ?? "樣本不足"}
          </p>
          <p className="text-xs">
            每位會員計一次，僅計同意且保留瀏覽紀錄者。排除本人、已撤回詢問及 QR
            海報，無法證明成交來源。
          </p>
        </section>
      ) : funnel ? (
        <section className="space-y-2">
          <h4 className="font-semibold">近 30 天新增物件 · 刊登轉換</h4>
          {(
            [
              ["已儲存", funnel.drafts],
              ["曾授權上架", funnel.authorized],
              ["目前公開", funnel.online],
            ] as const
          ).map(([title, n]) => (
            <div key={title}>
              <label>
                {title} · {n} 件
                <progress className="block w-full" value={n} max={Math.max(1, funnel.drafts)} />
              </label>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["未曾授權", funnel.drafts - funnel.authorized],
                ["曾授權，目前未公開", funnel.authorized - funnel.online],
              ] as const
            ).map(([label, n]) => (
              <div className="rounded-xl bg-secondary p-3" key={label}>
                {label}
                <strong className="block text-lg">{n >= 0 ? n + " 件" : "需核對"}</strong>
              </div>
            ))}
          </div>
          <p>曾授權物件中仍公開 {ratio(funnel.online, funnel.authorized) ?? "樣本不足"}</p>
          <p>目前公開占新增物件 {ratio(funnel.online, funnel.drafts) ?? "無法計算"}</p>
          <p>
            {funnel.drafts
              ? "曾授權上架比例 " + (ratio(funnel.authorized, funnel.drafts) ?? "無法計算")
              : "尚無新增物件"}{" "}
            · 以仍保留的物件計算，重複上架只計一次。
          </p>
        </section>
      ) : (
        <p>進階統計暫無法取得</p>
      )}
      {s && (
        <>
          <section aria-label="詢問成效" className="space-y-2 rounded-xl bg-background p-3">
            <h4 className="font-semibold">
              詢問會員中已確認看房 {ratio(s.bookings, s.contacts) ?? "樣本不足"}
            </h4>
            <p className="text-xs">
              以本物件累計詢問會員為分母，計算目前有已確認看房的會員比例。每人只計一次，包含曾撤回詢問者。
            </p>
          </section>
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
