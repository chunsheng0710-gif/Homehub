import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SlidersHorizontal, SearchX } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { SaveSearch } from "@/components/member/SaveSearch";
import { PublicListingGrid } from "@/components/listings/PublicListingGrid";
import type { PublicListing } from "@/lib/public-listings";
import { FilterPanel } from "./FilterPanel";
import { activeFilterCount, type SearchParams } from "@/lib/search-params";
import { restoreSearchScroll } from "@/lib/search-return";
import type { TransactionType } from "@/types/listing";

const SORT_LABELS = (mode: TransactionType) => ({
  latest: "最新刊登",
  price_asc: mode === "sale" ? "價格低到高" : "租金低到高",
  price_desc: mode === "sale" ? "價格高到低" : "租金高到低",
  area_desc: "坪數大到小",
});

interface Props {
  mode: TransactionType;
  title: string;
  search: SearchParams;
  listings: PublicListing[];
  total: number;
  page: number;
  loading?: boolean;
  failed?: boolean;
  onRetry?: () => void;
  onChange: (patch: Partial<SearchParams>) => void;
  onClear: () => void;
}

export function SearchPage({
  mode,
  title,
  search,
  listings,
  total,
  page,
  loading,
  failed,
  onRetry,
  onChange,
  onClear,
}: Props) {
  const [open, setOpen] = useState(false);
  const historyKey = useLocation({
    select: (location) => location.state.__TSR_key ?? location.state.key,
  });
  useEffect(() => {
    restoreSearchScroll(!loading && !failed && listings.length > 0);
  }, [historyKey, listings.length, loading, failed]);
  const count = activeFilterCount(search);
  const sorts = SORT_LABELS(mode);
  return (
    <div className="mx-auto max-w-6xl px-5 pb-12 pt-6 md:pt-10">
      <div className="av-page-heading">
        <p className="av-kicker text-sky-deep">{mode === "sale" ? "FOR SALE" : "FOR RENT"}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-primary md:text-4xl">
          {title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          <Link
            className="inline-flex min-h-11 items-center font-semibold text-primary"
            to={mode === "sale" ? "/rent" : "/buy"}
            search={{ city: search.city, district: search.district, q: search.q }}
          >
            切換至{mode === "sale" ? "租屋" : "買屋"} →
          </Link>
        </p>
        <SaveSearch search={search} mode={mode} />
      </div>

      <div className="mt-6 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block" aria-label="篩選條件">
          <div className="av-surface sticky top-24 p-5">
            <FilterPanel search={search} mode={mode} onChange={onChange} />
            {count > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="mt-6 w-full rounded-full border border-border py-2.5 text-sm font-semibold text-primary"
              >
                清除全部條件
              </button>
            )}
          </div>
        </aside>

        <div className="min-w-0">
          <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-20 -mx-5 mb-5 flex flex-wrap items-center gap-2 border-b border-border bg-background/95 px-5 py-3 backdrop-blur-md lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-sm font-semibold text-primary lg:hidden"
            >
              <SlidersHorizontal className="size-4" />
              篩選
              {count > 0 && (
                <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground">
                  {count}
                </span>
              )}
            </button>
            <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground" aria-live="polite">
              共 <span className="font-semibold tabular-nums text-primary">{total}</span> 筆公開物件
            </p>
            <label htmlFor="sort" className="sr-only">
              排序
            </label>
            <select
              id="sort"
              value={search.sort ?? "latest"}
              onChange={(e) =>
                onChange({ sort: e.target.value === "latest" ? undefined : e.target.value })
              }
              className="h-11 shrink-0 rounded-xl border border-border bg-background px-3 text-sm font-medium text-primary"
            >
              {Object.entries(sorts).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {count > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="mb-4 text-sm font-semibold text-sky-deep underline-offset-4 hover:underline lg:hidden"
            >
              清除全部條件
            </button>
          )}

          {failed ? (
            <div role="alert" className="space-y-3 py-8 text-center">
              <p>暫時無法取得公開物件</p>
              <button type="button" onClick={onRetry} className="rounded-lg border px-4 py-3">
                重新查詢
              </button>
            </div>
          ) : loading ? (
            <div role="status" className="space-y-4 py-3">
              <p className="text-center text-sm text-muted-foreground">正在確認公開物件…</p>
              <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
                {[0, 1].map((n) => (
                  <div className="av-skeleton aspect-[5/3] rounded-2xl" key={n} />
                ))}
              </div>
            </div>
          ) : listings.length > 0 ? (
            <div className="[&>div]:lg:grid-cols-2 [&>div]:xl:grid-cols-3">
              <PublicListingGrid
                key={JSON.stringify(search)}
                tools
                listings={listings}
                returnSearch={search}
              />
            </div>
          ) : (
            <div className="av-empty px-6 py-12 text-center">
              <span className="av-empty-icon">
                <SearchX className="size-7" aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-lg font-bold text-primary">找不到符合條件的物件</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                試著放寬價格、坪數或行政區條件看看。
              </p>
              <button
                type="button"
                onClick={onClear}
                className="mt-6 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
              >
                清除全部條件
              </button>
            </div>
          )}
          <nav aria-label="搜尋分頁" className="mt-6 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={loading || failed || page <= 1}
              onClick={() => onChange({ page: page - 1 })}
              className="rounded-lg border px-4 py-3 disabled:opacity-40"
            >
              上一頁
            </button>
            <span className="text-sm">第 {page} 頁</span>
            <button
              type="button"
              disabled={loading || failed || page >= 10000 || page * 20 >= total}
              onClick={() => onChange({ page: page + 1 })}
              className="rounded-lg border px-4 py-3 disabled:opacity-40"
            >
              下一頁
            </button>
          </nav>
        </div>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="flex max-h-[88dvh] flex-col rounded-t-2xl p-0">
          <SheetHeader className="border-b border-border px-5 py-4 text-left">
            <SheetTitle className="text-primary">篩選條件</SheetTitle>
            <SheetDescription>選擇後結果會立即更新。</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <FilterPanel search={search} mode={mode} onChange={onChange} />
          </div>
          <div className="flex gap-2 border-t border-border px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            <button
              type="button"
              onClick={onClear}
              className="h-12 flex-1 rounded-xl border border-border text-sm font-semibold text-primary"
            >
              清除全部
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-12 flex-[2] rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
            >
              顯示 {total} 筆結果
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
