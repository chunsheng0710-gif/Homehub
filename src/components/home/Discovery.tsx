import { ChevronDown } from "lucide-react";
import { useState } from "react";
import catalog from "@/data/history-lock.json";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/AuthProvider";
import { useMemberWorkspace } from "@/components/member/useMemberWorkspace";
import { supabase } from "@/integrations/supabase/client";
import { drops } from "@/lib/insights";
import { formatPrice } from "@/lib/format";
import { canDisplayPublicData, publicFreshness, publicSearchQuery } from "@/lib/public-cache";
import { PublicListingGrid } from "@/components/listings/PublicListingGrid";
export function PriceChanges({ favorites }: { favorites?: string[] }) {
  const q = useQuery({
    ...publicFreshness,
    queryKey: ["public-listings", "drops"],
    enabled: !favorites || !!favorites.length,
    queryFn: async () => {
      const db: SupabaseClient = supabase;
      const r = await db.rpc("av54_drops");
      if (r.error) throw Error();
      return drops.parse(r.data);
    },
  });
  if (!canDisplayPublicData(q))
    return favorites?.length && q.isError ? <p>暫時無法取得開價異動。</p> : null;
  const rows = q.data
    ?.filter((l) => !favorites || favorites.includes(l.id))
    .slice(0, favorites ? 100 : 4);
  if (!rows?.length) return null;
  return (
    <section className="mx-auto max-w-6xl p-5 space-y-3">
      <h3 className="font-bold text-xl">{favorites ? "收藏降價提醒" : "近期調降開價"}</h3>
      {rows.map((l) => (
        <Link
          key={l.id}
          to="/property/$id"
          params={{ id: l.id }}
          className="block p-4 bg-secondary rounded-xl break-words"
        >
          {l.title}
          <br />
          <s className="text-sm">{formatPrice(l.prior_price, l.transaction_type)}</s> →{" "}
          <strong>{formatPrice(l.price_twd, l.transaction_type)}</strong>
        </Link>
      ))}
      <p className="text-xs">
        比對本站開始記錄後兩次不同的公開開價，非成交價。取近 30 天最新 100 件調降紀錄。
      </p>
    </section>
  );
}
export function ContinueSearch() {
  const { user, isLoading } = useAuth();
  return !isLoading && user ? <History key={user.id} userId={user.id} /> : null;
}
function History({ userId }: { userId: string }) {
  const { data } = useMemberWorkspace(userId);
  const rows = data?.views.flatMap((r) => (r.listing ? [r.listing] : [])).slice(0, 3);
  const first = rows?.[0];
  if (!first || !first.city || !first.district) return null;
  return (
    <section className="mx-auto max-w-6xl px-5 py-6 space-y-4">
      <h2 className="text-xl font-semibold">接著上次看</h2>
      <div className="flex gap-3 overflow-x-auto">
        {rows?.map((l) => (
          <Link
            className="p-3 bg-secondary rounded-xl shrink-0 truncate max-w-60"
            key={l.id}
            to="/property/$id"
            params={{ id: l.id }}
          >
            {l.title}
          </Link>
        ))}
      </div>
      <LocalPicks
        city={first.city}
        district={first.district}
        rent={first.transaction_type === "rent"}
        exclude={rows?.map((r) => r.id) ?? []}
      />
    </section>
  );
}
function LocalPicks({
  city,
  district,
  rent,
  exclude,
}: {
  city: string;
  district: string;
  rent: boolean;
  exclude: (string | null)[];
}) {
  const q = useQuery(publicSearchQuery({ city, district }, rent ? "rent" : "sale", 6));
  const picks = q.data?.listings.filter((l) => !exclude.includes(l.id)).slice(0, 3);
  if (!canDisplayPublicData(q) || !picks?.length) return null;
  return (
    <>
      <p>
        {city}
        {district} · 依最近瀏覽的區域與買租類型推薦
      </p>
      <div className="res-feed">
        <PublicListingGrid listings={picks} />
      </div>
    </>
  );
}

const files = import.meta.glob<string>("../../data/history/*.json", {
  query: "?raw",
  import: "default",
});
const cities = ["台中市", "台北市", "高雄市", "台南市", "新北市", "桃園市"];
export function CityPulse() {
  const [city, select] = useState(cities[0]!);
  const year = catalog.cutoff.slice(0, 4);
  const query = useQuery({
    queryKey: ["city-history", city, catalog.cutoff],
    staleTime: Infinity,
    retry: 1,
    queryFn: async () => {
      const code = Object.entries(catalog.cities).find(([, name]) => name === city)?.[0];
      const load = files["../../data/history/" + code + ".json"];
      if (!load) throw Error();
      const history: Record<string, Record<string, Record<string, number[]>>> = JSON.parse(
        await load(),
      );
      return Object.entries(history)
        .filter(([name]) => name !== "*")
        .flatMap(([area, all]) => {
          const row = all["0"]?.[year];
          if (!row || !Number.isFinite(row[0]) || !(row[0]! >= 5) || !(row[1]! > 0)) return [];
          return [{ area, count: row[0]!, median: row[1]! }];
        })
        .sort((a, b) => b.count - a.count || a.area.localeCompare(b.area, "zh-TW"))
        .slice(0, 3);
    },
  });
  const rows = query.data ?? [];
  return (
    <section className="mx-auto max-w-6xl px-5 py-7">
      <div className="rounded-3xl p-5 md:p-8 bg-[#0B1B32] text-white">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <p className="text-xs tracking-widest text-[#87CEFA]">AREA REPORT · {year}</p>
            <h2 className="text-xl font-semibold mt-1">成交樣本較多的區域</h2>
          </div>
          <div className="relative">
            <select
              aria-label="探索城市"
              className="min-h-11 appearance-none bg-[#153654] text-white rounded-xl pl-4 pr-10"
              value={city}
              onChange={(e) => select(e.target.value)}
            >
              {cities.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 -translate-y-1/2 right-3 size-4 text-white"
            />
          </div>
        </div>
        <p className="text-sm text-slate-300 mt-4">四類住宅 · 每坪成交單價中位數</p>
        <div className="my-4 grid gap-3 md:grid-cols-3 min-h-36">
          {query.isPending ? (
            <p role="status">正在讀取區域統計…</p>
          ) : query.isError ? (
            <button onClick={() => void query.refetch()}>載入失敗，重新讀取</button>
          ) : !rows.length ? (
            <p>尚無足夠樣本</p>
          ) : (
            rows.map((r) => (
              <a
                className="block py-2"
                key={r.area}
                href={"/?" + new URLSearchParams({ view: "market", city, district: r.area })}
              >
                <div className="flex justify-between items-baseline">
                  <strong>{r.area}</strong>
                  <span className="text-sm">
                    {r.count.toLocaleString("zh-TW")} 筆 · {(r.median / 10000).toFixed(2)} 萬
                  </span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-full mt-2">
                  <div
                    className="h-full rounded-full bg-[#87CEFA]"
                    style={{ width: (100 * r.count) / rows[0]!.count + "%" }}
                  />
                </div>
              </a>
            ))
          )}
        </div>
        <p className="text-xs leading-5 text-slate-300">
          長條依有效筆數排序，非網站人氣。內政部實價登錄 · {year} 年截至 {catalog.cutoff}
          ，非完整年度。點選區域查看篩選方式。
        </p>
        <details className="text-xs">
          <summary className="cursor-pointer py-3">資料來源與授權</summary>
          <a href={catalog.dataset} rel="noreferrer" target="_blank" className="underline">
            內政部開放資料
          </a>{" "}
          ·{" "}
          <a href={catalog.license} rel="noreferrer" target="_blank" className="underline">
            政府資料開放授權條款
          </a>{" "}
          · 取得於 {catalog.retrieved}
        </details>
      </div>
    </section>
  );
}
