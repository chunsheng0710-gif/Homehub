import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { publicFreshness, canDisplayPublicData } from "@/lib/public-cache";
import { searchPublicListings } from "@/lib/public-listings";
import type { SearchParams } from "@/lib/search-params";
import { privateQueryKey } from "@/lib/private-cache";
import { formatPrice } from "@/lib/format";
export function Watchlist({
  userId,
  searchId,
  filters,
  since,
  rent,
}: {
  userId: string;
  searchId: string;
  filters: SearchParams;
  since: string;
  rent: boolean;
}) {
  const [open, toggle] = useState(false);
  const q = useQuery({
    ...publicFreshness,
    queryKey: [...privateQueryKey("matches", userId), searchId, since, filters, rent],
    enabled: open,
    queryFn: () => searchPublicListings({ ...filters, sort: "latest" }, rent ? "rent" : "sale", 5),
  });
  const hits = q.data?.listings.filter(
    (l) => l.published_at && Date.parse(l.published_at) > Date.parse(since),
  );
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary className="py-3 cursor-pointer">儲存後新上架 · 最多 5 件</summary>
      {open &&
        (q.isError ? (
          <button onClick={() => void q.refetch()}>讀取失敗，點此重試</button>
        ) : !canDisplayPublicData(q) ? (
          <p>正在比對…</p>
        ) : hits?.length ? (
          hits.map((l) => (
            <Link
              key={l.id}
              className="block py-3 underline break-words"
              to="/property/$id"
              params={{ id: l.id }}
            >
              {l.title} · {formatPrice(l.price_twd, l.transaction_type)}
            </Link>
          ))
        ) : (
          <p>目前沒有新的符合物件</p>
        ))}
    </details>
  );
}
