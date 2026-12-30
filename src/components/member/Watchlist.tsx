import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { publicFreshness, canDisplayPublicData } from "@/lib/public-cache";
import { searchPublicListings } from "@/lib/public-listings";
import type { SearchParams } from "@/lib/search-params";
import { privateQueryKey } from "@/lib/private-cache";
import { formatPrice, formatOptionalArea } from "@/lib/format";
import { picks } from "@/lib/member-picks";
import { savedFilters } from "@/lib/member-workspace";
export type PickMode = "latest" | "budget" | "new";
type SortProps = { mode: PickMode; setMode: (mode: PickMode) => void };
type Search = {
  id: string;
  label: string;
  transaction_type: string;
  created_at: string;
  filters: unknown;
};
type Props = SortProps & {
  userId: string;
  favorites: string[];
  searches: Search[];
  selected: string;
  choose: (id: string) => void;
};
export function Watchlist({ userId, favorites, searches, selected, choose, mode, setMode }: Props) {
  const current = searches.find((s) => s.id === selected) ?? searches[0];
  if (!current) return <p>在買屋或租屋頁儲存搜尋，就能追蹤符合條件的物件。</p>;
  const parsed = savedFilters.safeParse(current.filters);
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        找房偏好
        <select
          className="mt-1 block w-full min-h-11 rounded-xl bg-background px-3 text-base"
          value={current.id}
          onChange={(e) => choose(e.target.value)}
        >
          {searches.map((s) => (
            <option key={s.id} value={s.id}>
              {s.transaction_type === "rent" ? "租屋" : "買屋"} · {s.label}
            </option>
          ))}
        </select>
      </label>
      {parsed.success ? (
        <Matches
          key={current.id}
          mode={mode}
          setMode={setMode}
          userId={userId}
          favorites={favorites}
          current={current}
          filters={parsed.data}
        />
      ) : (
        <p>條件已失效，請重新儲存搜尋。</p>
      )}
    </div>
  );
}
function Matches({
  userId,
  favorites,
  current,
  filters,
  mode,
  setMode,
}: SortProps & {
  userId: string;
  favorites: string[];
  current: Search;
  filters: SearchParams;
}) {
  const rent = current.transaction_type === "rent";

  const q = useQuery({
    ...publicFreshness,
    queryKey: [...privateQueryKey("matches", userId), current.id, filters, rent],
    queryFn: () => searchPublicListings({ ...filters, sort: "latest" }, rent ? "rent" : "sale", 20),
  });
  const result =
    canDisplayPublicData(q) && q.data
      ? picks(q.data.listings, current.created_at, favorites, mode)
      : null;
  return (
    <div className="space-y-3">
      <div className="flex rounded-xl bg-background p-1 text-sm">
        {(
          [
            ["latest", "未收藏優先"],
            ["new", "新上架"],
            ["budget", "低價優先"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="min-h-11 flex-1 rounded-lg aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {q.isError ? (
        <button type="button" onClick={() => void q.refetch()}>
          讀取失敗，點此重試
        </button>
      ) : !result ? (
        <p role="status">正在比對…</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground" role="status">
            比對最新 {q.data?.listings.length} 件符合物件，儲存後新上架 {result.recent}{" "}
            件。每次顯示前 5 件。
          </p>
          {result.shown.length === 0 && (
            <p>{mode === "new" ? "目前沒有新的符合物件" : "目前沒有符合物件"}</p>
          )}
          {result.shown.map(({ listing: l, recent, saved }) => (
            <Link
              key={l.id}
              className="block rounded-xl bg-background p-3 break-words"
              to="/property/$id"
              params={{ id: l.id }}
            >
              <span className="text-xs text-muted-foreground">
                {l.city}
                {l.district} · {formatOptionalArea(l.area_ping)}
                {recent && " · 新上架"}
                {saved && " · 已收藏"}
              </span>
              <span className="block font-semibold">{l.title}</span>
              <strong>{formatPrice(l.price_twd, l.transaction_type)}</strong>
            </Link>
          ))}
        </>
      )}
      <Link className="block py-3 underline" to={rent ? "/rent" : "/buy"} search={filters}>
        查看全部與調整條件
      </Link>
    </div>
  );
}
