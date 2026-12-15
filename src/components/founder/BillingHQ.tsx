import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { appendPriceInput, archivePlanInput, billingKey, createPlanInput } from "@/lib/billing";
import { priceEffectiveUtc } from "@/lib/billing";
import {
  appendBillingPrice,
  archiveBillingPlan,
  createBillingPlan,
  getBillingCatalog,
} from "@/lib/billing.functions";
import { requireFounderSession } from "@/lib/founder";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

const field = "mt-1 w-full min-w-0 rounded-lg border bg-background px-3 py-2";
const dateLabel = (value: string) => new Date(value).toLocaleString("zh-TW");

export default function BillingHQ({ userId }: { userId: string }) {
  const client = useQueryClient();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [planId, setPlanId] = useState("");
  const [price, setPrice] = useState("");
  const [quota, setQuota] = useState("");
  const [days, setDays] = useState("30");
  const [effective, setEffective] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const query = useQuery({
    ...publicFreshness,
    queryKey: billingKey(userId),
    queryFn: async () => {
      const result = await getBillingCatalog({ data: { expectedOwner: userId } });
      requireFounderSession(userId, result.ownerId, true);
      return result;
    },
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;
  const selected = data?.plans.find((plan) => plan.id === planId && plan.status === "draft");
  const create = createPlanInput.safeParse({ expectedOwner: userId, code, name, reason });
  const archive = archivePlanInput.safeParse({ expectedOwner: userId, planId, reason });

  async function run(action: () => Promise<{ ownerId: string }>) {
    if (pending.current || !confirmed || !data) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await action();
      requireFounderSession(userId, result.ownerId, true);
      toast.success("收費草稿已更新，未啟用收費");
      setConfirmed(false);
      setReason("");
    } catch {
      toast.error("操作失敗，請確認權限、方案及價格生效時間");
    } finally {
      try {
        await client.invalidateQueries({ queryKey: billingKey(userId) });
      } finally {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  function addPrice() {
    if (!selected || !price.trim() || !quota.trim() || !days.trim()) return;
    try {
      const input = appendPriceInput.parse({
        expectedOwner: userId,
        planId,
        price: Number(price),
        quota: Number(quota),
        days: Number(days),
        effective: priceEffectiveUtc(effective),
        reason,
      });
      void run(() => appendBillingPrice({ data: input }));
    } catch {
      toast.error("請確認整數價格、刊登額度、有效天數及未來生效時間");
    }
  }

  return (
    <section className="min-w-0 space-y-4 rounded-xl border p-3">
      <h3 className="text-lg font-bold">刊登方案與價格管理</h3>
      <p className="text-sm text-muted-foreground">
        僅管理草稿及封存方案。無付款、訂閱啟用或額度變更。
      </p>
      {query.isError ? (
        <div role="alert">
          <p>無法確認收費管理資料</p>
          <Button onClick={() => void query.refetch()}>重新讀取收費資料</Button>
        </div>
      ) : !data ? (
        <p role="status">正在確認收費管理權限…</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            顯示最多100個方案、500筆價格版本及最近50筆稽核紀錄。
          </p>
          <fieldset
            className="min-w-0 space-y-3"
            disabled={busy}
            onChange={() => setConfirmed(false)}
          >
            <h4 className="font-bold">新增草稿方案</h4>
            <label className="block text-sm">
              方案代碼
              <input className={field} value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
            <label className="block text-sm">
              方案名稱
              <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <h4 className="font-bold">調整既有草稿方案</h4>
            <label className="block text-sm">
              選擇方案
              <select
                aria-label="選擇方案"
                className={field}
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              >
                <option value="">請選擇草稿</option>
                {data.plans
                  .filter((plan) => plan.status === "draft")
                  .map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-sm">
              價格（新台幣）
              <input
                className={field}
                type="number"
                min={0}
                max={1000000}
                step={1}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              刊登額度
              <input
                className={field}
                type="number"
                min={1}
                max={10000}
                step={1}
                value={quota}
                onChange={(e) => setQuota(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              有效天數
              <input
                className={field}
                type="number"
                min={1}
                max={366}
                step={1}
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              生效時間（裝置本地時間）
              <input
                className={field}
                type="datetime-local"
                value={effective}
                onChange={(e) => setEffective(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              收費異動原因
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
            確認方案及異動內容，操作會留下稽核紀錄。
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy || !confirmed || !create.success}
              onClick={() => {
                if (create.success) void run(() => createBillingPlan({ data: create.data }));
              }}
            >
              新增草稿
            </Button>
            <Button disabled={busy || !confirmed || !selected} onClick={addPrice}>
              新增價格版本
            </Button>
            <Button
              variant="outline"
              disabled={busy || !confirmed || !selected || !archive.success}
              onClick={() => {
                if (archive.success) void run(() => archiveBillingPlan({ data: archive.data }));
              }}
            >
              封存方案
            </Button>
          </div>
          <h4 className="font-bold">方案與價格歷史</h4>
          {data.plans.length === 0 && <p>尚無刊登方案</p>}
          {data.plans.map((plan) => (
            <article key={plan.id} className="min-w-0 space-y-2 rounded-lg border p-3">
              <h5 className="break-words font-semibold">{plan.name}</h5>
              <p className="break-all text-sm">
                {plan.code} · {plan.status === "draft" ? "草稿" : "已封存"}
              </p>
              {data.prices
                .filter((row) => row.plan_id === plan.id)
                .map((row) => (
                  <div key={row.id} className="space-y-1 rounded-md border p-2 text-sm">
                    <p>
                      V{row.version} · NT$ {row.price_twd.toLocaleString()}
                    </p>
                    <p>
                      {row.listing_quota} 件 · {row.duration_days} 天
                    </p>
                    <p>預定生效：{dateLabel(row.effective_at)}</p>
                  </div>
                ))}
            </article>
          ))}
          <h4 className="font-bold">收費異動稽核</h4>
          {data.audit.length === 0 && <p>尚無收費異動</p>}
          {data.audit.map((row) => (
            <article key={row.id} className="space-y-1 break-words rounded-lg border p-3 text-sm">
              <p>
                {row.action === "create_plan"
                  ? "建立草稿"
                  : row.action === "append_price"
                    ? "新增價格版本"
                    : "封存方案"}
              </p>
              <p className="break-all">方案：{row.plan_id}</p>
              <p className="break-all">操作者：{row.actor_id}</p>
              <p>原因：{row.reason}</p>
              <p>{dateLabel(row.created_at)}</p>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
