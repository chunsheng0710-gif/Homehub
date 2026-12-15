import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SubscriptionSummary } from "@/components/agent/SubscriptionSummary";
import { getBillingCatalog } from "@/lib/billing.functions";
import { billingKey, priceEffectiveUtc } from "@/lib/billing";
import { requireFounderSession } from "@/lib/founder";
import { publicFreshness, canDisplayPublicData } from "@/lib/public-cache";
import {
  cancelSubscriptionInput,
  createSubscriptionInput,
  subscriptionKey,
} from "@/lib/subscriptions";
import {
  cancelSubscriptionDraft,
  createSubscriptionDraft,
  getFounderSubscriptions,
} from "@/lib/subscriptions.functions";

const field = "mt-1 w-full min-w-0 rounded-lg border bg-background px-3 py-2";

export default function SubscriptionHQ({ userId }: { userId: string }) {
  const client = useQueryClient();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [agentId, setAgentId] = useState("");
  const [priceId, setPriceId] = useState("");
  const [starts, setStarts] = useState("");
  const [reason, setReason] = useState("");
  const [cancelId, setCancelId] = useState("");
  const [operation, setOperation] = useState("create");
  const [confirmed, setConfirmed] = useState(false);
  const query = useQuery({
    ...publicFreshness,
    queryKey: subscriptionKey(userId, "founder"),
    queryFn: async () => {
      const result = await getFounderSubscriptions({ data: { expectedOwner: userId } });
      requireFounderSession(userId, result.ownerId, true);
      return result;
    },
  });
  const catalog = useQuery({
    ...publicFreshness,
    queryKey: billingKey(userId),
    queryFn: async () => {
      const result = await getBillingCatalog({ data: { expectedOwner: userId } });
      requireFounderSession(userId, result.ownerId, true);
      return result;
    },
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;
  const plans =
    canDisplayPublicData(catalog) && catalog.data?.ownerId === userId ? catalog.data : null;
  const startMs = new Date(starts).getTime();
  const versions = plans
    ? plans.prices.filter(
        (price) =>
          plans.plans.some((plan) => plan.id === price.plan_id && plan.status === "draft") &&
          Date.parse(price.effective_at) <= startMs &&
          !plans.prices.some(
            (other) =>
              other.plan_id === price.plan_id &&
              Date.parse(other.effective_at) <= startMs &&
              Date.parse(other.effective_at) > Date.parse(price.effective_at),
          ),
      )
    : [];
  const selected = versions.find((price) => price.id === priceId);
  const cancel = data?.subscriptions.find(
    (row) => row.subscriptionId === cancelId && row.status === "draft",
  );

  async function submit() {
    if (pending.current || !confirmed || !data || !plans) return;
    pending.current = true;
    setBusy(true);
    try {
      let result;
      if (operation === "create") {
        if (!selected) throw new Error("價格版本無效");
        const input = createSubscriptionInput.parse({
          expectedOwner: userId,
          agentId: agentId.trim(),
          priceId,
          starts: priceEffectiveUtc(starts),
          reason,
        });
        result = await createSubscriptionDraft({ data: input });
      } else {
        if (!cancel) throw new Error("草稿無效");
        const input = cancelSubscriptionInput.parse({
          expectedOwner: userId,
          subscriptionId: cancelId,
          reason,
        });
        result = await cancelSubscriptionDraft({ data: input });
      }
      requireFounderSession(userId, result.ownerId, true);
      setReason("");
      setConfirmed(false);
      toast.success("訂閱草稿已更新，未啟用收費");
    } catch {
      toast.error("操作失敗，請確認房仲資格、價格版本、期限及權限");
    } finally {
      try {
        await client.invalidateQueries({ queryKey: ["private", userId, "subscriptions"] });
      } finally {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <section className="mt-4 min-w-0 space-y-4 rounded-xl border p-3">
      <h3 className="text-lg font-bold">房仲訂閱草稿管理</h3>
      <p className="text-sm text-muted-foreground">不啟用收費，不改變正式刊登權限。</p>
      {query.isError || catalog.isError ? (
        <div role="alert">
          <p>無法確認訂閱管理資料</p>
          <Button onClick={() => void Promise.all([query.refetch(), catalog.refetch()])}>
            重新讀取訂閱
          </Button>
        </div>
      ) : !data || !plans ? (
        <p role="status">正在確認訂閱管理權限…</p>
      ) : (
        <>
          <fieldset
            className="min-w-0 space-y-3"
            disabled={busy}
            onChange={() => setConfirmed(false)}
          >
            <label className="block text-sm">
              訂閱操作
              <select
                aria-label="訂閱操作"
                className={field}
                value={operation}
                onChange={(e) => setOperation(e.target.value)}
              >
                <option value="create">建立訂閱草稿</option>
                <option value="cancel">取消訂閱草稿</option>
              </select>
            </label>
            {operation === "create" ? (
              <>
                <label className="block text-sm">
                  房仲會員 UUID
                  <input
                    className={field}
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  預定開始時間（裝置本地時間）
                  <input
                    type="datetime-local"
                    className={field}
                    value={starts}
                    onChange={(e) => {
                      setStarts(e.target.value);
                      setPriceId("");
                    }}
                  />
                </label>
                <label className="block text-sm">
                  適用價格版本
                  <select
                    aria-label="適用價格版本"
                    className={field}
                    value={priceId}
                    onChange={(e) => setPriceId(e.target.value)}
                  >
                    <option value="">請選擇</option>
                    {versions.map((price) => (
                      <option key={price.id} value={price.id}>
                        {plans.plans.find((plan) => plan.id === price.plan_id)?.name} V
                        {price.version}
                        {" · NT$ "}
                        {price.price_twd}
                      </option>
                    ))}
                  </select>
                </label>
                {selected && (
                  <p className="text-sm">
                    預計到期：
                    {new Date(startMs + selected.duration_days * 86400000).toLocaleString("zh-TW")}
                    {" · "}
                    {selected.listing_quota}件 · {selected.duration_days}天
                  </p>
                )}
              </>
            ) : (
              <label className="block text-sm">
                選擇待取消草稿
                <select
                  aria-label="選擇待取消草稿"
                  className={field}
                  value={cancelId}
                  onChange={(e) => setCancelId(e.target.value)}
                >
                  <option value="">請選擇</option>
                  {data.subscriptions
                    .filter((row) => row.status === "draft")
                    .map((row) => (
                      <option key={row.subscriptionId} value={row.subscriptionId}>
                        {row.agentId} · V{row.priceVersion}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label className="block text-sm">
              訂閱異動原因
              <textarea
                className={field}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          </fieldset>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            確認房仲、價格版本及訂閱異動內容。
          </label>
          <Button
            disabled={
              busy ||
              !confirmed ||
              !reason.trim() ||
              (operation === "create" ? !selected || !agentId.trim() : !cancel)
            }
            onClick={() => void submit()}
          >
            確認訂閱草稿異動
          </Button>
          <h4 className="font-bold">最近50筆訂閱草稿</h4>
          {data.subscriptions.length === 0 && <p>尚無訂閱草稿</p>}
          {data.subscriptions.map((row) => (
            <article key={row.subscriptionId} className="space-y-2">
              <p className="break-all text-sm">房仲：{row.agentId}</p>
              <SubscriptionSummary row={row} />
            </article>
          ))}
          <h4 className="font-bold">最近50筆訂閱稽核</h4>
          {data.audit.map((row) => (
            <article key={row.id} className="break-words rounded-lg border p-2 text-sm">
              <p>{row.action === "create_draft" ? "建立草稿" : "取消草稿"}</p>
              <p className="break-all">訂閱：{row.subscription_id}</p>
              <p className="break-all">操作者：{row.actor_id}</p>
              <p>原因：{row.reason}</p>
              <p>{new Date(row.created_at).toLocaleString("zh-TW")}</p>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
