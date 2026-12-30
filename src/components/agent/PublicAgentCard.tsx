import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CardTools, Portfolio } from "./CardTools";
import { supabase } from "@/integrations/supabase/client";
import { publicCard } from "@/lib/agent-pro";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

export function PublicAgentCard({ id }: { id: string }) {
  const [position, setPosition] = useState({ id, page: 0 });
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
      <div className="space-y-4 rounded-3xl bg-gradient-to-br from-[#0B1B32] to-[#153654] p-6 text-white sm:p-10">
        <p className="text-sm tracking-wide text-[#87CEFA]">ARELVONI 寓序里 · 房仲資格已核驗</p>
        <h1 className="break-words text-3xl font-semibold">{card.publicName}</h1>
        <p className="break-words">{card.brokerageName}</p>
        <p className="whitespace-pre-wrap break-words">{card.bio}</p>
        <nav aria-label="房仲名片導覽" className="flex flex-wrap gap-2 pt-2 text-sm">
          <a href="#agent-homes" className="rounded-full bg-white px-4 py-3 text-[#0B1B32]">
            查看物件 · {card.listings.length}
          </a>
          <a href="#agent-share" className="rounded-full border border-white/40 px-4 py-3">
            聯絡與分享
          </a>
        </nav>
      </div>
      <div className="av-anchor" id="agent-share">
        <CardTools card={card} />
      </div>
      <h2 id="agent-homes" className="av-anchor text-xl font-semibold">
        公開授權物件
      </h2>
      <Portfolio
        card={card}
        index={position.id === id ? position.page : 0}
        set={(page) => setPosition({ id, page })}
      />{" "}
      <p className="text-sm text-muted-foreground">物件資訊以最新公開頁面為準。</p>
    </section>
  );
}
