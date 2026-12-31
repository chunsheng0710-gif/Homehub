import { CaseDesk } from "@/components/trust/Cases";
import { AnonymousAnalytics } from "./AnonymousAnalytics";
import { AdReview } from "./AdReview";
import { Performance } from "@/components/agent/Performance";
import { FounderStorage } from "./FounderStorage";
import { CarinaAccess } from "./CarinaAccess";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FounderMemberDirectory } from "./FounderMemberDirectory";
import { FounderOperations } from "./FounderOperations";
import { FounderPhotoCheck } from "./FounderPhotoCheck";
import { FounderAgentQualification } from "./FounderAgentQualification";
import { FounderAgentPreview } from "./FounderAgentPreview";
import { AdminReview } from "@/components/agent/AdminReview";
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
  const access = useQuery({
    ...publicFreshness,
    queryKey: [...founderKey(userId), "access"],
    queryFn: async () => {
      const result = await getFounderAccess({ data: { expectedOwner: userId } });
      requireFounderSession(userId, result.ownerId, true);
      return result.allowed;
    },
  });
  if (access.isError) {
    return (
      <section className="mt-6 space-y-2 rounded-2xl border p-4" role="alert">
        <p>無法確認管理權限，管理資料暫時不顯示。</p>
        <Button variant="outline" onClick={() => void access.refetch()}>
          重新確認管理權限
        </Button>
      </section>
    );
  }
  // Keep field nodes mounted across the 30s check. A paused, failed or denied
  // check always removes the tree. Mask privileged content while rechecking.
  const checking = access.isFetching && access.isFetchedAfterMount && access.isSuccess;
  if ((!checking && !canDisplayPublicData(access)) || access.data !== true) return null;
  return (
    <section
      className={
        "mt-6 min-w-0 space-y-4" +
        (checking ? " invisible [&_input:focus]:visible [&_textarea:focus]:visible" : "")
      }
      aria-busy={checking}
      onSubmitCapture={(e) => {
        if (checking) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onClickCapture={(e) => {
        if (checking) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      aria-label="創辦人營運工作台"
    >
      <div className="av-page-heading">
        <p className="av-kicker text-sky-deep">FOUNDER · OPERATIONS</p>
        <h2 className="mt-1 text-2xl font-semibold text-primary">創辦人營運工作台</h2>
        <p className="mt-2 text-sm text-muted-foreground">MFA 已驗證 · 管理平台營運及資格審核。</p>
      </div>
      <nav aria-label="創辦人快速導覽" className="av-quick-nav">
        <a href="#founder-overview">營運總覽</a>
        <a href="#founder-review">審核中心</a>
        <a href="#founder-carina">Carina 授權</a>
        <a href="#founder-preview">房仲預覽</a>
        <a href="#founder-qualification">名片資格</a>
        <a href="#founder-operations">物件管理</a>
        <a href="#founder-photo-check">照片安全</a>
      </nav>
      <div id="founder-overview" className="av-anchor">
        <Performance userId={userId} lid={null} />
        <AnonymousAnalytics key={userId} userId={userId} />
        <FounderPanel key={userId} userId={userId} search={search} setSearch={setSearch} />
      </div>
      <div id="founder-review" className="av-anchor">
        <details className="av-surface p-4">
          <summary className="py-3 font-semibold">信任中心案件審核</summary>
          <CaseDesk owner={userId} staff />
        </details>
        <FounderReviewEntry key={userId + "-review"} userId={userId} />
      </div>
      <div id="founder-carina" className="av-anchor">
        <CarinaAccess key={userId} />
      </div>
      <div id="founder-preview" className="av-anchor">
        <FounderAgentPreview key={userId} userId={userId} />
      </div>
      <div id="founder-qualification" className="av-anchor">
        <FounderAgentQualification key={userId + "-qualification"} userId={userId} />
      </div>
      <div id="founder-operations" className="av-anchor">
        <FounderOperations userId={userId} search={operations} setSearch={setOperations} />
      </div>
      <div id="founder-photo-check" className="av-anchor">
        <FounderStorage userId={userId} />
        <AdReview key={"ads" + userId} />
        <FounderPhotoCheck key={userId} />
      </div>
    </section>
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
  const pending = useRef(false);
  const query = useQuery({
    ...publicFreshness,
    queryKey: [...founderKey(userId), "overview"],
    queryFn: () => getFounderOverview({ data: { expectedOwner: userId } }),
  });
  const refreshing = query.isSuccess && query.isFetchedAfterMount && query.isFetching;
  const data =
    (refreshing || canDisplayPublicData(query)) && query.data?.ownerId === userId
      ? query.data
      : null;
  const input = adminChange.safeParse({ expectedOwner: userId, targetId, reason, grant });

  async function submit() {
    if (refreshing || !input.success || !confirmed || !data || pending.current) return;
    pending.current = true;
    setConfirmed(false);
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
        pending.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <section
      className={
        "av-surface min-w-0 space-y-6 p-4 sm:p-6" +
        (refreshing ? " invisible [&_input:focus]:visible [&_textarea:focus]:visible" : "")
      }
      aria-busy={refreshing}
    >
      <h2 className="text-xl font-semibold tracking-tight text-primary">
        ARELVONI HQ 創辦人管理中心
      </h2>
      <p className="text-sm text-muted-foreground">營運統計及管理員授權。正式收費尚未開放。</p>
      <p className="text-sm text-muted-foreground">
        創辦人身分與一般會員角色分開管理。房仲資格審核須具備正式授權。
      </p>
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
            <section
              className="grid gap-2 bg-secondary rounded-2xl p-4 text-sm"
              aria-label="營運待辦"
            >
              <h4 className="font-semibold">優先處理</h4>
              {data.pendingApplications === 0 && <p>目前沒有等候審核的申請。</p>}
              {data.pendingApplications > 0 && (
                <a href="#founder-review" className="block rounded-xl bg-secondary p-3 font-medium">
                  有 {data.pendingApplications} 件申請等候審核 →
                </a>
              )}
              {data.publishedListings === 0 && (
                <p>目前沒有公開物件。可先確認刊登流程與照片服務。</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <a href="#founder-photo-check" className="bg-background rounded-xl p-3 text-center">
                  照片異常紀錄
                </a>
                <a
                  href={data.publishedListings ? "#founder-operations" : "#founder-preview"}
                  className="bg-background rounded-xl p-3 text-center"
                >
                  {data.publishedListings ? "查核物件" : "預覽刊登流程"}
                </a>
              </div>
              {data.viewing && data.viewing.inquiries > 0 && data.viewing.requested === 0 && (
                <p>目前的詢問尚未產生看房申請。</p>
              )}
            </section>
            <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  ["待審核申請", data.pendingApplications],
                  ["公開物件", data.publishedListings],
                  ["會員總數", data.members],
                  ["正常會員", data.activeMembers],
                  ["房仲角色數", data.agents],
                  ["管理員數", data.admins],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className={
                      label === "待審核申請"
                        ? "rounded-2xl bg-primary text-primary-foreground p-4"
                        : "av-metric p-4"
                    }
                  >
                    <dt className="text-sm">{label}</dt>
                    <dd className="mt-1 break-all text-2xl font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="space-y-2 rounded-2xl bg-secondary p-4">
                <h4 className="font-semibold">正常會員占比</h4>
                {data.members > 0 &&
                data.activeMembers >= 0 &&
                data.activeMembers <= data.members ? (
                  <>
                    <p className="text-2xl font-semibold tabular-nums text-primary">
                      {((100 * data.activeMembers) / data.members).toFixed(1)}%
                    </p>
                    <progress
                      className="h-3 w-full accent-primary"
                      aria-label="正常會員占比"
                      max={data.members}
                      value={data.activeMembers}
                    />
                    <p className="text-xs text-muted-foreground">
                      以正常會員數除以會員總數，僅反映帳號狀態。
                    </p>
                  </>
                ) : (
                  <p>目前沒有可計算的會員比例。</p>
                )}
              </div>
            </div>
            {data.viewing && (
              <section aria-label="看房轉換漏斗" className="av-surface space-y-3 p-4">
                <h4 className="font-semibold">從詢問到確認看房</h4>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  依未撤回的詢問案件統計，包含已結案案件。每筆詢問只計一次，已確認不代表實際到場。
                </p>
                {!data.viewing.inquiries ? (
                  <p>尚無詢問，暫無轉換率。</p>
                ) : (
                  <>
                    {(
                      [
                        ["全部詢問", data.viewing.inquiries],
                        ["曾提出看房", data.viewing.requested],
                        ["目前已確認", data.viewing.confirmed],
                      ] as const
                    ).map(([label, n]) => (
                      <div key={label} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span>{label}</span>
                          <strong>{n} 件</strong>
                        </div>
                        <progress
                          max={data.viewing?.inquiries}
                          value={n}
                          className="h-3 w-full"
                          aria-label={label}
                        />
                      </div>
                    ))}
                    <p className="font-semibold text-primary">
                      詢問中已確認看房的比例{" "}
                      {((100 * data.viewing.confirmed) / data.viewing.inquiries).toFixed(1)}%
                    </p>
                  </>
                )}
              </section>
            )}
          </section>
          <FounderMemberDirectory userId={userId} search={search} setSearch={setSearch} />
          <form
            className="space-y-4 rounded-xl border p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <h3 className="font-bold">管理員權限設定</h3>
            <p className="text-sm text-muted-foreground">
              先在會員搜尋確認目標會員，再填入其 UUID。不可變更自己的權限。
            </p>
            <label className="block text-sm">
              目標會員 UUID
              <input
                className="mt-1 h-11 w-full rounded-lg border bg-background px-3 text-base"
                value={targetId}
                disabled={busy}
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
                className="mt-1 h-11 w-full rounded-lg border bg-background px-3 text-base"
                value={grant ? "grant" : "revoke"}
                disabled={busy}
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
                className="mt-1 w-full rounded-lg border bg-background p-3 text-base"
                value={reason}
                disabled={busy}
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
                disabled={busy}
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

function FounderReviewEntry({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="av-surface space-y-3 p-5">
      <h2 className="text-xl font-semibold text-primary">創辦人房仲審核</h2>
      <p className="text-sm text-muted-foreground">
        核准、拒絕或退回補件，所有操作均保留審核紀錄。
      </p>
      <Button variant="outline" onClick={() => setOpen(!open)}>
        {open ? "關閉房仲審核" : "開啟房仲審核"}
      </Button>
      {open && <AdminReview key={userId} userId={userId} founderMode />}
    </section>
  );
}
