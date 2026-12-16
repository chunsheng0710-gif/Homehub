import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { MemberStatusControl } from "./MemberStatusControl";
import { founderKey, founderMemberSearch } from "@/lib/founder";
import { searchFounderMembers } from "@/lib/founder.functions";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

const roleNames = { consumer: "一般會員", agent: "房仲會員", admin: "管理員" } as const;

export function FounderMemberDirectory({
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
    queryKey: [...founderKey(userId), "member-directory", term],
    queryFn: () => searchFounderMembers({ data: { expectedOwner: userId, query: term } }),
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;

  return (
    <section aria-label="會員查詢" className="min-w-0 space-y-3 rounded-xl border p-3">
      <h3 className="font-bold">會員搜尋</h3>
      <p className="text-sm text-muted-foreground">以會員名稱或完整 UUID 搜尋，最多顯示20筆。</p>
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
          會員名稱或 UUID
          <input
            className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
            value={draft}
            maxLength={100}
            onChange={(event) => {
              setSearch({ draft: event.target.value, term: "" });
            }}
          />
        </label>
        <Button type="submit" disabled={!input.success || query.isFetching}>
          搜尋會員
        </Button>
      </form>
      {term && query.isError && <p role="alert">無法取得會員資料，請重新搜尋。</p>}
      {term && !query.isError && !data && <p role="status">查詢會員中…</p>}
      {data && (
        <div className="space-y-2">
          <p role="status">搜尋結果：{data.members.length} 筆</p>
          {data.members.map((member) => (
            <div key={member.id} className="space-y-1 break-words rounded-lg border p-3 text-sm">
              <p className="font-semibold">{member.display_name}</p>
              <p className="break-all">UUID：{member.id}</p>
              <p>{member.status === "active" ? "帳號正常" : "帳號已停用"}</p>
              <p>{member.roles.map((role) => roleNames[role]).join("、") || "未設定角色"}</p>
              <MemberStatusControl
                key={member.id + member.status}
                userId={userId}
                memberId={member.id}
                status={member.status}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
