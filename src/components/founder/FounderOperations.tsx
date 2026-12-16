import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ListingModerationControl } from "./ListingModerationControl";
import { founderKey, founderMemberSearch } from "@/lib/founder";
import { searchFounderOperations } from "@/lib/founder.functions";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

const qualifications = {
  pending: "審核中",
  approved: "已核准",
  rejected: "已拒絕",
  needs_revision: "待補件",
} as const;
const statuses = { draft: "草稿", published: "已上架", unlisted: "已下架" } as const;

export function FounderOperations({
  userId,
  search,
  setSearch,
}: {
  userId: string;
  search: { draft: string; term: string };
  setSearch: (value: { draft: string; term: string }) => void;
}) {
  const { draft, term } = search;
  const input = founderMemberSearch.safeParse({ expectedOwner: userId, query: draft });
  const query = useQuery({
    ...publicFreshness,
    enabled: term.length >= 2,
    queryKey: [...founderKey(userId), "operations", term],
    queryFn: () => searchFounderOperations({ data: { expectedOwner: userId, query: term } }),
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;
  return (
    <section aria-label="房仲及物件查詢" className="min-w-0 space-y-3 rounded-xl border p-3">
      <h3 className="font-bold">房仲與物件管理</h3>
      <p className="text-sm text-muted-foreground">
        各顯示最多20筆，物件處分須確認並留下稽核紀錄。
      </p>
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!input.success) return;
          if (term === input.data.query) void query.refetch();
          else setSearch({ draft, term: input.data.query });
        }}
      >
        <label className="block text-sm">
          房仲名稱、公司、物件標題或 UUID
          <input
            className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
            maxLength={100}
            value={draft}
            onChange={(event) => setSearch({ draft: event.target.value, term: "" })}
          />
        </label>
        <Button type="submit" disabled={!input.success || query.isFetching}>
          查詢營運資料
        </Button>
      </form>
      {term && query.isError && <p role="alert">營運查詢失敗，請重新搜尋。</p>}
      {term && !query.isError && !data && <p role="status">查詢營運資料中…</p>}
      {data && (
        <>
          <h4 className="font-medium">房仲結果：{data.agents.length} 筆</h4>
          {data.agents.map((agent) => (
            <article key={agent.id} className="space-y-1 break-words rounded-lg border p-3 text-sm">
              <p className="font-semibold">{agent.display_name}</p>
              <p className="break-all">UUID：{agent.id}</p>
              <p>{agent.brokerage_name ?? "公司未提供"}</p>
              <p>資格：{qualifications[agent.qualification]}</p>
              <p>{agent.status === "active" ? "帳號正常" : "帳號已停用"}</p>
              <p>創始名額：{agent.founding_slot ?? "無"}</p>
              <p>優惠到期：{agent.ends_at ?? "無"}</p>
            </article>
          ))}
          <h4 className="font-medium">物件結果：{data.listings.length} 筆</h4>
          {data.listings.map((listing) => (
            <article
              key={listing.id}
              className="space-y-1 break-words rounded-lg border p-3 text-sm"
            >
              <p className="font-semibold">{listing.title}</p>
              <p className="break-all">物件 UUID：{listing.id}</p>
              <p className="break-all">房仲 UUID：{listing.agent_id}</p>
              <p>{[listing.city, listing.district].join(" ")}</p>
              <p>{listing.transaction_type === "sale" ? "買屋" : "租屋"}</p>
              <p>刊登狀態：{statuses[listing.status]}</p>
              <p>{listing.visible ? "目前公開" : "目前未公開"}</p>
              <ListingModerationControl
                key={listing.id + String(listing.blocked)}
                userId={userId}
                listingId={listing.id}
                blocked={listing.blocked}
              />
              <h5 className="font-medium">最近5筆物件處分</h5>
              {listing.moderation_audit.length === 0 && <p>尚無處分紀錄</p>}
              {listing.moderation_audit.map((entry) => (
                <div key={entry.id} className="space-y-1 rounded border p-2">
                  <p>{entry.action === "block" ? "強制下架並封鎖" : "解除刊登封鎖"}</p>
                  <p>處分原因：{entry.reason}</p>
                  <p className="break-all">操作者：{entry.actor_id}</p>
                  <p>{entry.created_at}</p>
                </div>
              ))}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
