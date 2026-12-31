import type { SupabaseClient } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { agentCardUrl, type PublicAgentCard } from "@/lib/agent-pro";
import { line } from "@/lib/insights";
import { poster } from "@/lib/agent-poster";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";
import { supabase } from "@/integrations/supabase/client";
import { PUBLIC_COLUMNS, type PublicListing } from "@/lib/public-listings";
import { PublicListingGrid } from "@/components/listings/PublicListingGrid";

export function CardTools({ card }: { card: PublicAgentCard }) {
  const [image, show] = useState(""),
    [msg, tell] = useState("");
  const url = agentCardUrl(card.cardId);
  const contact = useQuery({
    ...publicFreshness,
    queryKey: ["public-agent-line", card.cardId],
    queryFn: async () => {
      const db: SupabaseClient = supabase;
      const r = await db.rpc("av54_contact", { cid: card.cardId });
      if (r.error) throw Error();
      return line.nullable().parse(r.data);
    },
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {canDisplayPublicData(contact) && contact.data && (
          <a
            rel="noreferrer"
            className="rounded-xl min-h-11 px-4 py-3 bg-primary text-primary-foreground"
            href={"https://line.me/R/ti/p/" + encodeURIComponent(contact.data)}
          >
            LINE 聯絡
          </a>
        )}
        <button
          className="rounded-xl min-h-11 px-4 bg-secondary"
          onClick={async () => {
            try {
              if (navigator.share) await navigator.share({ title: card.publicName, url });
              else {
                await navigator.clipboard.writeText(url);
                tell("已複製連結");
              }
            } catch (e) {
              if (!(e instanceof Error && e.name === "AbortError")) tell("請複製網址列連結");
            }
          }}
        >
          分享名片
        </button>
        <button
          className="rounded-xl min-h-11 px-4 bg-secondary"
          onClick={() => {
            try {
              show(image ? "" : poster(card));
            } catch {
              tell("無法製作圖片，請改用分享連結");
            }
          }}
        >
          {image ? "收合圖片" : "製作 QR 名片"}
        </button>
      </div>
      {msg && <p role="status">{msg}</p>}
      {image && (
        <>
          <img src={image} alt="房仲分享名片與 QR Code" className="w-full max-w-xs rounded-xl" />
          <a download="ARELVONI.png" href={image} className="block underline py-3">
            下載名片圖 · 也可長按儲存
          </a>
        </>
      )}
    </div>
  );
}
export function Portfolio({
  card,
  index,
  set,
}: {
  card: PublicAgentCard;
  index: number;
  set: (page: number) => void;
}) {
  const page = Math.max(0, Math.min(index, Math.ceil(card.listings.length / 6) - 1));
  const ids = card.listings.slice(page * 6, page * 6 + 6).map((l) => l.id);
  const q = useQuery({
    ...publicFreshness,
    queryKey: ["public-listings", "portfolio", card.cardId, ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const r = await supabase
        .from("public_property_listings")
        .select(PUBLIC_COLUMNS)
        .in("id", ids)
        .overrideTypes<PublicListing[], { merge: false }>();
      if (r.error) throw Error();
      return ids.flatMap((id) => r.data.filter((l) => l.id === id));
    },
  });
  if (!ids.length) return <p>目前沒有公開物件。</p>;
  return (
    <>
      {q.isError ? (
        <button onClick={() => void q.refetch()}>重新讀取物件</button>
      ) : canDisplayPublicData(q) && q.data ? (
        <PublicListingGrid listings={q.data} tools />
      ) : (
        <p>確認公開物件中…</p>
      )}
      {card.listings.length > 6 && (
        <div className="flex gap-4 items-center">
          <button disabled={page === 0} className="p-3" onClick={() => set(page - 1)}>
            上一頁
          </button>
          {page + 1} / {Math.ceil(card.listings.length / 6)}
          <button
            className="p-3"
            disabled={(page + 1) * 6 >= card.listings.length}
            onClick={() => set(page + 1)}
          >
            下一頁
          </button>
        </div>
      )}
    </>
  );
}
