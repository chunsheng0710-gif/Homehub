import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getListingDashboard } from "@/lib/listing-management.functions";
import { getInquiries } from "@/lib/inquiries.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { formatArea, formatPrice } from "@/lib/format";
import { taipeiToday } from "@/lib/agent-pro";
import { Performance } from "@/components/agent/Performance";
import { ListingShare } from "@/components/property/ListingShare";
import { WorkbenchCalendar } from "./WorkbenchCalendar";
import { getWorkbenchReviews } from "./workbench.functions";
import { daysUntil, filterInventory, type InventoryRow, type ReviewSummary } from "./model";

const statusLabels = {
  all: "全部",
  draft: "草稿",
  published: "已標記上架",
  unlisted: "已下架",
} as const;
const reviewLabels = {
  "not-submitted": "尚未送審",
  pending: "待審",
  returned: "補件",
  approved: "曾核准",
  revoked: "已撤回",
  changed: "版本已變更",
  unknown: "未能確認",
} as const;
const bookingLabels: Record<string, string> = {
  requested: "待確認",
  proposed: "待改期回覆",
  confirmed: "已確認",
  declined: "已婉拒",
  cancelled: "已取消",
};
const inquiryLabels: Record<string, string> = {
  new: "待處理",
  read: "已讀（不代表已聯絡）",
  closed: "已結案",
  withdrawn: "已撤回",
};
const control = "min-h-11 min-w-0 rounded-xl border bg-background px-3 py-2 text-sm";
const panel = "av-surface min-w-0 space-y-4 p-4 sm:p-6";
export function WorkbenchInventory({
  rows,
  reviews,
  today,
  userId,
  openListing,
}: {
  rows: InventoryRow[];
  reviews: ReviewSummary[];
  today: string;
  userId: string;
  openListing?: ((id: string) => void) | undefined;
}) {
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("all");
  const [review, setReview] = useState("all");
  const [sort, setSort] = useState("recent");
  const [dueOnly, setDueOnly] = useState(false);
  const [sharing, setSharing] = useState<string | null>(null);
  const visibleRows = filterInventory(
    rows,
    reviews,
    { search, mode, review, sort, dueOnly },
    today,
  );
  const byId = new Map(reviews.map((r) => [r.id, r]));
  return (
    <section className={panel} aria-label="本頁物件工作清單">
      <div>
        <h2 className="text-xl font-semibold">物件工作清單</h2>
        <p className="text-sm text-muted-foreground">
          搜尋、排序及審核狀態僅涵蓋目前這批物件。正式上架、下架、複製草稿、照片及價格修訂沿用原流程。
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm">
          本頁物件名稱
          <input
            className={control}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋名稱"
          />
        </label>
        <label className="grid gap-1 text-sm">
          交易類型
          <select
            aria-label="交易類型"
            className={control}
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="all">全部類型</option>
            <option value="sale">出售</option>
            <option value="rent">出租</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          署名進度
          <select
            aria-label="署名進度"
            className={control}
            value={review}
            onChange={(e) => setReview(e.target.value)}
          >
            <option value="all">全部進度</option>
            {Object.entries(reviewLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          排序
          <select
            aria-label="排序"
            className={control}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="recent">最近更新</option>
            <option value="low">價格低至高</option>
            <option value="high">價格高至低</option>
          </select>
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} />
        只看七天內到期及已逾期委託
      </label>
      <p role="status" className="text-sm">
        顯示 {visibleRows.length}／{rows.length} 件
      </p>
      {visibleRows.length === 0 && <p className="text-muted-foreground">本頁沒有符合的物件。</p>}
      {visibleRows.map((row) => {
        const checked = byId.get(row.id);
        const due = daysUntil(checked?.mandateEnd ?? null, today);
        return (
          <article
            key={row.id}
            className="min-w-0 space-y-3 rounded-2xl border p-4 [overflow-wrap:anywhere]"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="min-w-0 flex-1 font-semibold">{row.title}</h3>
              <span className="rounded-lg bg-secondary px-2 py-1 text-xs">
                {row.status === "published"
                  ? row.visible === true
                    ? "目前公開"
                    : row.visible === false
                      ? "已暫停公開"
                      : "公開狀態未確認"
                  : (statusLabels[row.status as keyof typeof statusLabels] ?? "狀態未確認")}
              </span>
            </div>
            <p className="text-sm">
              {formatPrice(row.price_twd, row.transaction_type === "rent" ? "rent" : "sale")} ·{" "}
              {formatArea(row.area_ping)} · {row.transaction_type === "rent" ? "出租" : "出售"}
            </p>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">署名審核</dt>
                <dd>
                  {reviewLabels[checked?.state ?? "unknown"]}
                  {checked?.valid && " · 原稿署名有效"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">委託申報期限</dt>
                <dd>
                  {checked?.mandateEnd ?? "未能確認"}
                  {due !== null && due <= 7 && (
                    <strong className="block">
                      {due < 0 ? "已逾期" : due === 0 ? "今日到期" : `${due} 天後到期`}
                    </strong>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">就緒照片</dt>
                <dd>{row.photoCount === null ? "未能確認" : `${row.photoCount} 張`}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">最後更新（台灣時間）</dt>
                <dd>
                  {new Date(row.updated_at).toLocaleDateString("zh-TW", {
                    timeZone: "Asia/Taipei",
                  })}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              {openListing ? (
                <button className={control} type="button" onClick={() => openListing(row.id)}>
                  開啟原物件管理
                </button>
              ) : (
                <a className={control} href="/agent">
                  前往原物件管理
                </a>
              )}
              {row.visible === true && checked?.valid === true && (
                <button
                  className={control}
                  type="button"
                  aria-expanded={sharing === row.id}
                  onClick={() => setSharing(sharing === row.id ? null : row.id)}
                >
                  合法分享工具
                </button>
              )}
            </div>
            {sharing === row.id && row.visible === true && checked?.valid === true && (
              <ListingShare listingId={row.id} />
            )}
            <Performance userId={userId} lid={row.id} />
          </article>
        );
      })}
    </section>
  );
}

export function AgentWorkbench({
  userId,
  openListing,
}: {
  userId: string;
  openListing?: ((id: string, filter: keyof typeof statusLabels, page: number) => void) | undefined;
}) {
  const [status, setStatus] = useState<keyof typeof statusLabels>("all");
  const [page, setPage] = useState(0);
  const inventory = useQuery({
    queryKey: [...privateQueryKey("agent-workbench", userId), status, page],
    queryFn: async () => {
      const r = await getListingDashboard({ data: { status, page } });
      assertSessionOwner(userId, r.ownerId);
      return r;
    },
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 30000,
    retry: false,
  });
  const ready = !inventory.isError && !!inventory.data;
  const ids = ready ? inventory.data!.rows.map((r) => r.id) : [];
  const reviews = useQuery({
    queryKey: [...privateQueryKey("agent-workbench-review", userId), ...ids],
    enabled: ready && ids.length > 0,
    queryFn: async () => {
      const r = await getWorkbenchReviews({ data: { expectedOwner: userId, ids } });
      assertSessionOwner(userId, r.ownerId);
      return r.reviews;
    },
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 30000,
    retry: false,
  });
  const inquiries = useQuery({
    queryKey: privateQueryKey("agent-workbench-inquiries", userId),
    enabled: ready,
    queryFn: async () => {
      const r = await getInquiries({ data: { expectedOwner: userId, scope: "agent" } });
      assertSessionOwner(userId, r.ownerId);
      if (r.scope !== "agent" || !r.canChat) throw new Error("無法確認詢問權限");
      return r.inquiries;
    },
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 30000,
    retry: false,
  });
  const [inquiryStatus, setInquiryStatus] = useState("all");
  if (inventory.isError)
    return (
      <p role="alert">
        無法確認房仲資格或讀取工作台。
        <button className={control} type="button" onClick={() => void inventory.refetch()}>
          重新確認
        </button>
      </p>
    );
  if (!inventory.data) return <p role="status">確認房仲資格及工作資料中…</p>;
  const { counts, allowance, rows } = inventory.data;
  const total = counts.draft + counts.published + counts.unlisted;
  const currentTotal = status === "all" ? total : counts[status];
  const reviewRows = reviews.isError ? [] : (reviews.data ?? []);
  const contactRows = inquiries.isError ? [] : (inquiries.data ?? []);
  const today = taipeiToday();
  const stats = [
    ["草稿", counts.draft],
    ["已標記上架", counts.published],
    ["下架", counts.unlisted],
    ["剩餘優惠額度", allowance.remaining],
    [
      "本頁待審",
      reviewRows.length === rows.length &&
      reviewRows.every((r) => r.state !== "unknown") &&
      !reviews.isError
        ? reviewRows.filter((r) => r.state === "pending").length
        : "—",
    ],
    [
      "本頁補件",
      reviewRows.length === rows.length &&
      reviewRows.every((r) => r.state !== "unknown") &&
      !reviews.isError
        ? reviewRows.filter((r) => r.state === "returned").length
        : "—",
    ],
    [
      "近期新詢問",
      inquiries.data && !inquiries.isError
        ? contactRows.filter((r) => r.status === "new").length
        : "—",
    ],
    [
      "近期待確認預約",
      inquiries.data && !inquiries.isError
        ? contactRows.filter((r) => r.booking?.status === "requested" && r.listing_visible).length
        : "—",
    ],
  ] as const;
  return (
    <div className="min-w-0 space-y-6" aria-label="房仲專業工作台">
      <section className="space-y-4 rounded-3xl bg-[#0B1B32] p-4 text-white sm:p-6">
        <h2 className="text-2xl font-semibold">房仲專業工作台</h2>
        <p className="text-sm">{today} · 刊登額度、工作提醒與近期詢問</p>
        <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {stats.map(([label, value]) => (
            <div className="rounded-xl bg-white/10 p-3" key={label}>
              <dt className="text-xs text-white/80">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs">
          上架數為管理狀態而非實際公開數；待審及補件依本頁，詢問與預約依最近 50 筆。
        </p>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        {Object.entries(statusLabels).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={control + " aria-pressed:bg-primary aria-pressed:text-primary-foreground"}
            aria-pressed={status === key}
            onClick={() => {
              setStatus(key as keyof typeof statusLabels);
              setPage(0);
            }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className={control}
          onClick={() => {
            void inventory.refetch();
            void reviews.refetch();
            void inquiries.refetch();
          }}
        >
          重新整理
        </button>
      </div>
      {reviews.isError && <p role="status">署名資訊暫時無法取得，不會因此視為已核准。</p>}
      <WorkbenchInventory
        key={userId}
        rows={rows}
        reviews={reviewRows}
        today={today}
        userId={userId}
        openListing={openListing ? (id) => openListing(id, status, page) : undefined}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className={control}
          disabled={page === 0}
          onClick={() => setPage((p) => p - 1)}
        >
          上一批
        </button>
        <span>
          第 {page + 1} 批 · 共 {currentTotal} 件
        </span>
        <button
          type="button"
          className={control}
          disabled={(page + 1) * 20 >= currentTotal || page >= 10000}
          onClick={() => setPage((p) => p + 1)}
        >
          下一批
        </button>
      </div>
      <section className={panel}>
        <h2 className="text-xl font-semibold">買方站內詢問</h2>
        <p className="text-sm text-muted-foreground">
          已取得站內聯絡同意的近期詢問；不建立外部客戶名單。
        </p>
        {inquiries.isError ? (
          <p role="alert">詢問資料目前無法確認。</p>
        ) : !inquiries.data ? (
          <p role="status">讀取詢問中…</p>
        ) : (
          <>
            <label className="grid max-w-sm gap-1 text-sm">
              處理進度
              <select
                aria-label="處理進度"
                className={control}
                value={inquiryStatus}
                onChange={(e) => setInquiryStatus(e.target.value)}
              >
                <option value="all">全部</option>
                {Object.entries(inquiryLabels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {contactRows
              .filter((r) => inquiryStatus === "all" || r.status === inquiryStatus)
              .map((r) => (
                <article key={r.id} className="rounded-xl border p-3 text-sm">
                  <p className="font-semibold">{inquiryLabels[r.status]}</p>
                  <p>
                    {new Date(r.created_at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}
                  </p>
                  {r.status !== "withdrawn" && r.message && (
                    <p className="mt-2 break-words whitespace-pre-wrap">{r.message}</p>
                  )}
                  {r.booking && <p>{bookingLabels[r.booking.status]}</p>}
                </article>
              ))}
            {!contactRows.filter((r) => inquiryStatus === "all" || r.status === inquiryStatus)
              .length && <p>沒有符合的近期詢問。</p>}
          </>
        )}
        <a
          href="/account#agent-contacts"
          className="inline-block min-h-11 content-center font-medium underline"
        >
          前往詢問處理與聯絡
        </a>
        <a
          href="/agent#agent-tools"
          className="ml-3 inline-block min-h-11 content-center font-medium underline"
        >
          使用原 CRM 備註工具
        </a>
      </section>
      {inquiries.data && !inquiries.isError && (
        <WorkbenchCalendar entries={contactRows} today={today} />
      )}
      <section className={panel}>
        <h2 className="text-xl font-semibold">曝光工具</h2>
        <p>
          在物件清單展開既有成效統計；只有確認公開且署名有效的物件可開啟分享介面，產生時仍會重新核對。
        </p>
        <p className="text-sm text-muted-foreground">
          免費優惠額度 {allowance.remaining} 件 · 不啟用付費方案或保證曝光。
        </p>
        <a className="inline-block underline" href="/account#account-plan">
          查看原刊登方案
        </a>
      </section>
    </div>
  );
}
