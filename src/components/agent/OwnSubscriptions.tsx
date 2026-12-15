import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { SubscriptionSummary } from "@/components/agent/SubscriptionSummary";
import { getOwnSubscriptions } from "@/lib/subscriptions.functions";
import { subscriptionKey } from "@/lib/subscriptions";
import { requireFounderSession } from "@/lib/founder";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

export function OwnSubscriptions({ userId }: { userId: string }) {
  const query = useQuery({
    ...publicFreshness,
    queryKey: subscriptionKey(userId, "own"),
    queryFn: async () => {
      const result = await getOwnSubscriptions({ data: { expectedOwner: userId } });
      requireFounderSession(userId, result.ownerId, true);
      return result;
    },
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;
  return (
    <section className="mt-6 min-w-0 space-y-3 rounded-xl border p-4">
      <h2 className="text-lg font-bold">我的訂閱草稿</h2>
      <p className="text-sm text-muted-foreground">僅供查詢及試算，既有創始房仲福利不變。</p>
      {query.isError ? (
        <div role="alert">
          <p>無法確認本人訂閱資料</p>
          <Button onClick={() => void query.refetch()}>重新讀取本人訂閱</Button>
        </div>
      ) : !data ? (
        <p role="status">確認本人訂閱中…</p>
      ) : (
        <>
          {data.subscriptions.length === 0 && <p>尚無訂閱草稿</p>}
          {data.subscriptions.map((row) => (
            <SubscriptionSummary key={row.subscriptionId} row={row} />
          ))}
        </>
      )}
    </section>
  );
}
