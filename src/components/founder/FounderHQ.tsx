import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FounderMemberDirectory } from "./FounderMemberDirectory";
import { FounderOperations } from "./FounderOperations";
import { FounderReports } from "./FounderReports";
import { FounderMfa } from "./FounderMfa";
import { adminChange, founderKey, requireFounderSession } from "@/lib/founder";
import { getFounderAccess, getFounderOverview, changePlatformAdmin } from "@/lib/founder.functions";
import { publicFreshness, canDisplayPublicData } from "@/lib/public-cache";

const BillingHQ = lazy(() => import("./BillingHQ"));
const SubscriptionHQ = lazy(() => import("./SubscriptionHQ"));

const auditLabels = {
  grant_admin: "新增管理員",
  revoke_admin: "撤銷管理員",
  suspend_member: "停權會員",
  restore_member: "恢復會員",
} as const;

export function FounderHQ({ userId }: { userId: string }) {
  // Keep only search input across fail-closed refreshes, never cached member results.
  const [search, setSearch] = useState({ draft: "", term: "" });
  const [operations, setOperations] = useState({ draft: "", term: "" });
  const client = useQueryClient();
  const access = useQuery({
    ...publicFreshness,
    queryKey: [...founderKey(userId), "access"],
    queryFn: async () => {
      const result = await getFounderAccess({ data: { expectedOwner: userId } });
      requireFounderSession(userId, result.ownerId, true);
      return result;
    },
  });
  if (!canDisplayPublicData(access) || !access.data) return null;
  if (access.data.requiresMfa) {
    return (
      <FounderMfa
        key={userId}
        userId={userId}
        onVerified={async () => {
          await client.invalidateQueries({ queryKey: ["private", userId] });
        }}
      />
    );
  }
  if (!access.data.allowed) return null;
  return (
    <>
      <FounderPanel key={userId} userId={userId} search={search} setSearch={setSearch} />
      <div className="mt-6">
        <FounderOperations userId={userId} search={operations} setSearch={setOperations} />
        <FounderReports userId={userId} />
      </div>
    </>
  );
}

function FounderPanel({
  userId,
  search,
  setSearch,
}: {
  userId: string;
  search: { draft: string; term: string };
  setSearch: (value: { draft: string; term: string }) => void;
}) {
  const client = useQueryClient();
  const [showBilling, setShowBilling] = useState(false);
  const [showSubscriptions, setShowSubscriptions] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [reason, setReason] = useState("");
  const [grant, setGrant] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    ...publicFreshness,
    queryKey: [...founderKey(userId), "overview"],
    queryFn: () => getFounderOverview({ data: { expectedOwner: userId } }),
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;
  const input = adminChange.safeParse({ expectedOwner: userId, targetId, reason, grant });

  async function submit() {
    if (!input.success || !confirmed || !data || busy) return;
    setBusy(true);
    try {
      const result = await changePlatformAdmin({ data: input.data });
      requireFounderSession(userId, result.ownerId, true);
      toast.success(result.changed ? "管理權限已更新" : "管理權限沒有變更");
      setConfirmed(false);
      setReason("");
    } catch {
      toast.error("管理權限異動失敗");
    } finally {
      try {
        await client.invalidateQueries({ queryKey: founderKey(userId) });
      } finally {
        setBusy(false);
      }
    }
  }

  return (
    <section className="mt-6 min-w-0 space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
      <h2 className="text-xl font-bold">HOMEHUB HQ 創辦人管理中心</h2>
      <p className="text-sm text-muted-foreground">營運統計及管理員授權。正式收費尚未開放。</p>
      {query.isError ? (
        <div role="alert">
          <p>無法確認創辦人管理資料</p>
          <Button onClick={() => void query.refetch()}>重新讀取</Button>
        </div>
      ) : !data ? (
        <p role="status">正在確認管理權限…</p>
      ) : (
        <>
          <section aria-label="營運統計" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">營運數據總覽</h3>
              <Button variant="outline" disabled={busy} onClick={() => void query.refetch()}>
                重新整理營運數據
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              最後更新：
              <time dateTime={new Date(query.dataUpdatedAt).toISOString()}>
                {new Intl.DateTimeFormat("zh-TW", {
                  dateStyle: "short",
                  timeStyle: "medium",
                }).format(query.dataUpdatedAt)}
              </time>
            </p>
            <dl className="grid grid-cols-2 gap-3">
              {[
                ["會員總數", data.members],
                ["正常會員", data.activeMembers],
                ["房仲角色數", data.agents],
                ["管理員數", data.admins],
                ["待審核申請", data.pendingApplications],
                ["公開物件", data.publishedListings],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-lg border p-3">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="break-all text-xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <FounderMemberDirectory userId={userId} search={search} setSearch={setSearch} />
          <form
            className="space-y-3 rounded-xl border p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <h3 className="font-bold">管理員權限設定</h3>
            <label className="block text-sm">
              目標會員 UUID
              <input
                className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
                value={targetId}
                onChange={(event) => {
                  setTargetId(event.target.value);
                  setConfirmed(false);
                }}
                required
              />
            </label>
            <label className="block text-sm">
              操作
              <select
                aria-label="操作"
                className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
                value={grant ? "grant" : "revoke"}
                onChange={(event) => {
                  setGrant(event.target.value === "grant");
                  setConfirmed(false);
                }}
              >
                <option value="grant">新增管理員</option>
                <option value="revoke">撤銷管理員</option>
              </select>
            </label>
            <label className="block text-sm">
              操作原因
              <textarea
                className="mt-1 w-full rounded-lg border bg-background p-3"
                value={reason}
                maxLength={500}
                onChange={(event) => {
                  setReason(event.target.value);
                  setConfirmed(false);
                }}
                required
              />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              確認目標會員及權限異動，操作將留下稽核紀錄。
            </label>
            <Button type="submit" disabled={busy || !input.success || !confirmed}>
              確認權限異動
            </Button>
          </form>
          <Button variant="outline" onClick={() => setShowBilling((value) => !value)}>
            {showBilling ? "收起刊登方案管理" : "開啟刊登方案管理"}
          </Button>
          {showBilling && (
            <Suspense fallback={<p role="status">載入收費管理…</p>}>
              <BillingHQ key={userId} userId={userId} />
            </Suspense>
          )}
          <Button variant="outline" onClick={() => setShowSubscriptions((value) => !value)}>
            {showSubscriptions ? "收起房仲訂閱管理" : "開啟房仲訂閱管理"}
          </Button>
          {showSubscriptions && (
            <Suspense fallback={<p role="status">載入訂閱管理…</p>}>
              <SubscriptionHQ key={userId} userId={userId} />
            </Suspense>
          )}
          <section className="space-y-2">
            <h3 className="font-bold">最近50筆權限稽核紀錄</h3>
            {data.audit.length === 0 && <p>尚無異動紀錄</p>}
            {data.audit.map((row) => (
              <div key={row.id} className="space-y-1 break-words rounded-lg border p-3 text-sm">
                <p className="font-medium">{auditLabels[row.action]}</p>
                <p className="break-all">操作者：{row.actor_id}</p>
                <p className="break-all">目標：{row.target_id}</p>
                <p>原因：{row.reason}</p>
                <p className="text-muted-foreground">{row.created_at}</p>
              </div>
            ))}
          </section>
        </>
      )}
    </section>
  );
}
