import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { publicCard } from "@/lib/agent-pro";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

export function PublicAgentCard({ id }: { id: string }) {
  const query = useQuery({
    ...publicFreshness,
    queryKey: ["public-agent-card", id],
    queryFn: async () => {
      const result = await supabase.rpc("get_agent_pro_card", { _card: id });
      if (result.error) throw new Error("無法讀取名片");
      if (result.data === null) return null;
      const card = publicCard.parse(result.data);
      if (card.cardId !== id) throw new Error("名片識別錯誤");
      return card;
    },
  });
  if (query.isError)
    return (
      <div role="alert" className="space-y-3 p-5">
        <p>暫時無法確認名片公開狀態。</p>
        <button className="rounded-xl border p-3" onClick={() => void query.refetch()}>
          重新確認
        </button>
      </div>
    );
  if (!canDisplayPublicData(query)) return <p>確認公開名片中…</p>;
  const card = query.data;
  if (!card) return <p>名片未公開、資格已失效或網址有誤。</p>;
  return (
    <section className="min-w-0 space-y-6">
      <div className="space-y-3 rounded-2xl bg-primary p-6 text-primary-foreground">
        <p className="text-sm">ARELVONI 寓序里｜房仲名片</p>
        <h1 className="break-words text-3xl font-semibold">{card.publicName}</h1>
        <p className="break-words">{card.brokerageName}</p>
        <p className="whitespace-pre-wrap break-words">{card.bio}</p>
      </div>
      <h2 className="text-xl font-semibold">公開授權物件</h2>
      {card.listings.length === 0 && <p>目前沒有公開物件。</p>}
      {card.listings.map((listing) => (
        <Link
          key={listing.id}
          to="/property/$id"
          params={{ id: listing.id }}
          className="block break-words rounded-xl border p-4 font-semibold"
        >
          {listing.title}
        </Link>
      ))}
      <p className="text-sm text-muted-foreground">物件資訊以最新公開頁面為準。</p>
    </section>
  );
}
