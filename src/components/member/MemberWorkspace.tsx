import { useState } from "react";
import { PriceChanges } from "@/components/home/Discovery";
import { Watchlist, type PickMode } from "./Watchlist";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { formatOptionalArea, formatPrice } from "@/lib/format";
import { savedFilters } from "@/lib/member-workspace";
import {
  changeMemberFavorite,
  clearMemberViews,
  removeMemberSearch,
} from "@/lib/member-workspace.functions";
import { useMemberWorkspace, useWorkspaceAction } from "./useMemberWorkspace";

export function MemberWorkspace({ userId }: { userId: string }) {
  const [choice, choose] = useState({ owner: userId, id: "" });
  const [sort, setSort] = useState<{ owner: string; mode: PickMode }>({
    owner: userId,
    mode: "latest",
  });
  const { query, data } = useMemberWorkspace(userId);
  const { busy, run } = useWorkspaceAction(userId);
  return (
    <section className="av-surface mt-6 min-w-0 space-y-5 p-4 sm:p-6">
      <h2 className="text-xl font-bold">個人找房中心</h2>
      {query.isError ? (
        <div role="alert">
          <p>無法取得私人找房資料</p>
          <Button onClick={() => void query.refetch()}>重新讀取</Button>
        </div>
      ) : !data ? (
        <p role="status">正在確認會員資料及公開物件…</p>
      ) : (
        <>
          <nav
            aria-label="找房紀錄"
            className="grid grid-cols-3 gap-1 rounded-xl bg-secondary text-center font-semibold text-sm"
          >
            <a className="py-3" href="#saved-homes">
              收藏 {data.favorites.length}
            </a>
            <a className="py-3" href="#saved-searches">
              搜尋 {data.searches.length}
            </a>
            <a className="py-3" href="#view-history">
              瀏覽 {data.views.length}
            </a>
          </nav>
          <section
            className="av-anchor min-w-0 rounded-2xl bg-secondary p-3 space-y-3"
            id="my-alerts"
            aria-label="找房動態"
          >
            <h3 className="font-bold">找房動態</h3>
            <a className="inline-block underline py-2" href="#account-inquiries">
              查看詢問與預約進度
            </a>
            <Watchlist
              key={userId}
              userId={userId}
              searches={data.searches}
              mode={sort.owner === userId ? sort.mode : "latest"}
              setMode={(mode) => setSort({ owner: userId, mode })}
              favorites={data.favorites.map((r) => r.reference.listing_id)}
              selected={choice.owner === userId ? choice.id : ""}
              choose={(id) => choose({ owner: userId, id })}
            />
            <PriceChanges favorites={data.favorites.map((r) => r.reference.listing_id)} />
          </section>
          <section id="saved-homes" className="av-anchor space-y-2">
            <h3 className="font-bold">我的收藏（{data.favorites.length}/200）</h3>
            {data.favorites.length === 0 && <p>尚無收藏</p>}
            {data.favorites.map(({ reference, listing }) => (
              <div
                key={reference.listing_id}
                className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-xl border p-3"
              >
                {listing ? (
                  <Link
                    className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1 break-words font-semibold"
                    to="/property/$id"
                    params={{ id: listing.id }}
                  >
                    <span className="underline">{listing.title}</span>
                    <span className="text-primary tabular-nums">
                      {formatPrice(listing.price_twd, listing.transaction_type)}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {listing.city}
                      {listing.district} · {formatOptionalArea(listing.area_ping)}
                    </span>
                  </Link>
                ) : (
                  <p>物件已不公開</p>
                )}
                <Button
                  variant="outline"
                  className="min-h-11 shrink-0"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () =>
                        changeMemberFavorite({
                          data: {
                            expectedOwner: userId,
                            listingId: reference.listing_id,
                            save: false,
                          },
                        }),
                      "已取消收藏",
                    )
                  }
                >
                  取消收藏
                </Button>
              </div>
            ))}
          </section>
          <section id="saved-searches" className="av-anchor space-y-2">
            <h3 className="font-bold">儲存搜尋（{data.searches.length}/30）</h3>
            {data.searches.length === 0 && <p>尚無儲存搜尋</p>}
            {data.searches.map((search) => {
              const filters = savedFilters.safeParse(search.filters);
              return (
                <div key={search.id} className="space-y-2 rounded-lg border p-3">
                  <p className="break-words">{search.label}</p>
                  {filters.success && (
                    <>
                      <a
                        href="#my-alerts"
                        className="block py-3 underline"
                        onClick={() => choose({ owner: userId, id: search.id })}
                      >
                        查看符合物件
                      </a>
                      {filters.data.city && filters.data.district && (
                        <a
                          className="block underline py-3"
                          href={
                            "/?" +
                            new URLSearchParams({
                              view: "market",
                              city: filters.data.city,
                              district: filters.data.district,
                            })
                          }
                        >
                          查看追蹤區域成交趨勢
                        </a>
                      )}
                    </>
                  )}
                  {filters.success && (
                    <Link
                      className="mr-3 underline"
                      to={search.transaction_type === "sale" ? "/buy" : "/rent"}
                      search={filters.data}
                    >
                      重新搜尋
                    </Link>
                  )}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          removeMemberSearch({
                            data: { expectedOwner: userId, searchId: search.id },
                          }),
                        "已刪除搜尋",
                      )
                    }
                  >
                    刪除搜尋
                  </Button>
                </div>
              );
            })}
          </section>
          <section id="view-history" className="av-anchor space-y-2">
            <h3 className="font-bold">最近瀏覽（{data.views.length}/50）</h3>
            <p className="text-sm text-muted-foreground">僅儲存你主動記錄的物件。</p>
            {data.views.map(({ reference, listing }) => (
              <div key={reference.listing_id} className="break-words rounded-lg border p-3">
                {listing ? (
                  <Link to="/property/$id" params={{ id: listing.id }} className="underline">
                    {listing.title}
                  </Link>
                ) : (
                  "物件已不公開"
                )}
              </div>
            ))}
            <Button
              variant="outline"
              disabled={busy || data.views.length === 0}
              onClick={() =>
                void run(
                  () => clearMemberViews({ data: { expectedOwner: userId } }),
                  "已清除瀏覽紀錄",
                )
              }
            >
              清除全部瀏覽紀錄
            </Button>
          </section>
        </>
      )}
    </section>
  );
}
