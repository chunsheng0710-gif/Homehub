import { closeListing } from "@/lib/insights.functions";
import { ListingShare } from "@/components/property/ListingShare";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Performance } from "./Performance";
import { ListingPhotos } from "@/components/agent/ListingPhotos";
import { ListingEditor } from "@/components/agent/ListingEditor";
import { AgentProWorkspace } from "@/components/agent/AgentProWorkspace";
import { invalidatePublicListings } from "@/lib/public-cache";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { changeListingPublication, getListingDashboard } from "@/lib/listing-management.functions";

const labels = { all: "全部", draft: "草稿", published: "已上架", unlisted: "已下架" } as const;
type Filter = keyof typeof labels;

export function ListingDashboard({
  userId,
  startNew = false,
}: {
  userId: string;
  startNew?: boolean;
}) {
  const [declaration, declare] = useState("");
  const [showPro, setShowPro] = useState(false);
  const [status, setStatus] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const [reviewAt] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoListing, setPhotoListing] = useState<string | null>(null);
  const [copy, setCopy] = useState(false);
  const [editor, setEditor] = useState<string | null | undefined>(startNew ? null : undefined);
  const navigate = useNavigate();
  function closeEditor() {
    setCopy(false);
    setEditor(undefined);
    if (startNew) void navigate({ to: "/agent", search: {}, replace: true });
  }
  const client = useQueryClient();
  const key = privateQueryKey("listing-dashboard", userId);
  const query = useQuery({
    queryKey: [...key, status, page],
    queryFn: async () => {
      const data = await getListingDashboard({ data: { status, page } });
      assertSessionOwner(userId, data.ownerId);
      return data;
    },
    staleTime: 0,
    refetchInterval: 30000,
    retry: false,
  });
  if (query.isPending) return <p>載入房仲物件中…</p>;
  if (query.isError || !query.data)
    return (
      <div role="alert" className="space-y-3">
        <p>無法讀取後台，請確認房仲資格或重新整理。</p>
        <Link to="/account">返回會員中心</Link>
        <Button onClick={() => void query.refetch()}>重新讀取</Button>
      </div>
    );
  const { counts, allowance, benefit, rows } = query.data;
  const total = counts.draft + counts.published + counts.unlisted;
  const filteredTotal = status === "all" ? total : counts[status];

  async function change(id: string, publish: boolean, version: string, mode?: "sale" | "rent") {
    if (publish && declaration !== userId + id + version) return;
    declare("");
    setBusy(true);
    try {
      const result = mode
        ? await closeListing({ data: { expectedOwner: userId, lid: id, version, mode } })
        : await changeListingPublication({
            data: publish
              ? {
                  listingId: id,
                  expectedOwner: userId,
                  publish: true,
                  rights: "listing-rights-v1",
                  version,
                }
              : { listingId: id, expectedOwner: userId, publish: false },
          });
      assertSessionOwner(userId, result.ownerId);
      toast.success(
        mode
          ? mode === "sale"
            ? "已標記已售並下架"
            : "已標記已租並下架"
          : publish
            ? "物件已上架"
            : "物件已下架",
      );
    } catch {
      toast.error("操作失敗，請確認授權、物件版本、資格及額度，或聯絡平台。");
    } finally {
      try {
        await client.invalidateQueries({ queryKey: [...privateQueryKey("insights", userId), id] });
        await invalidatePublicListings(client);
        await client.invalidateQueries({ queryKey: key });
      } finally {
        setBusy(false);
      }
    }
  }

  return (
    <div className="space-y-6">
      {editor !== undefined && (
        <ListingEditor
          key={editor ?? "new"}
          copy={copy}
          userId={userId}
          listingId={editor}
          onClose={() => {
            closeEditor();
            void client.invalidateQueries({ queryKey: key });
          }}
          onSaved={async () => {
            closeEditor();
            await client.invalidateQueries({ queryKey: key });
          }}
        />
      )}
      {photoListing && (
        <div>
          <Button disabled={photoBusy} onClick={() => setPhotoListing(null)}>
            關閉照片管理
          </Button>
          <ListingPhotos
            onBusy={setPhotoBusy}
            key={photoListing}
            userId={userId}
            listingId={photoListing}
          />
        </div>
      )}
      <nav aria-label="房仲工作台快速導覽" className="av-quick-nav">
        <a href="#agent-tools">專業工具</a>
        <a href="#agent-inventory">物件總覽</a>
        <a href="#agent-allowance">刊登額度</a>
        <a href="#agent-properties">物件清單</a>
        <Link className="col-span-2 md:col-span-4" to="/account" hash="agent-contacts">
          前往房仲詢問與看房行事曆
        </Link>
      </nav>
      <div id="agent-tools" className="av-anchor av-action-row">
        <Button variant="outline" onClick={() => setShowPro(!showPro)}>
          {showPro ? "關閉 Agent Pro" : "開啟 Agent Pro"}
        </Button>
        {editor === undefined && (
          <Button
            className="min-h-11 rounded-xl"
            disabled={!!photoListing || busy}
            onClick={() => {
              declare("");
              setEditor(null);
            }}
          >
            新增物件
          </Button>
        )}
      </div>
      {showPro && <AgentProWorkspace key={userId} userId={userId} />}
      <div id="agent-inventory" className="av-anchor grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["全部", total],
          ["草稿", counts.draft],
          ["已上架", counts.published],
          ["已下架", counts.unlisted],
        ].map(([label, value]) => (
          <div key={label} className="av-metric p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-3xl font-semibold tracking-tight tabular-nums text-primary">
              {value}
            </p>
          </div>
        ))}
      </div>
      <section id="agent-allowance" className="av-anchor av-surface space-y-2 p-5">
        <h2 className="text-lg font-semibold text-primary">刊登額度</h2>
        <p>
          已上架 {counts.published} 件｜可用額度 {allowance.limit} 件｜剩餘 {allowance.remaining} 件
        </p>
        {benefit && (
          <p>
            創始房仲第 {benefit.founding_slot} 名｜到期：
            {new Date(benefit.ends_at).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" })}
          </p>
        )}
        {!allowance.active ? (
          <p role="status">目前沒有有效刊登優惠，仍可管理及下架既有物件。</p>
        ) : (
          <p role="status">
            剩餘 {allowance.daysRemaining} 天
            {allowance.daysRemaining <= 7 ? "，優惠即將到期。" : "。"}
          </p>
        )}
        <p className="text-sm text-muted-foreground">實際上架資格與額度以資料庫判定為準。</p>
      </section>
      <div id="agent-properties" className="av-anchor flex flex-wrap gap-2" aria-label="物件狀態">
        {(Object.keys(labels) as Filter[]).map((filter) => (
          <Button
            key={filter}
            className="min-h-11 rounded-lg"
            variant={filter === status ? "default" : "outline"}
            aria-pressed={filter === status}
            onClick={() => {
              setStatus(filter);
              setPage(0);
            }}
          >
            {labels[filter]}
          </Button>
        ))}
      </div>
      {rows.length === 0 && (
        <p className="av-empty p-6 text-center text-muted-foreground">目前沒有符合條件的物件。</p>
      )}
      {rows.map((row) => (
        <article key={row.id} className="av-surface space-y-3 p-5">
          <h3 className="break-words font-semibold text-primary">{row.title}</h3>
          <p>
            {row.transaction_type === "sale" ? "買賣" : "租賃"}｜{labels[row.status]}｜ NT${" "}
            {row.price_twd.toLocaleString("zh-TW")}
            {row.transaction_type === "rent" ? "/月" : ""}｜{row.area_ping} 坪
          </p>
          {row.status === "published" && (
            <details className="rounded-xl bg-secondary px-3">
              <summary className="cursor-pointer py-3 font-semibold">分享物件與 QR 海報</summary>
              <ListingShare listingId={row.id} />
            </details>
          )}
          {row.status === "published" && (
            <div className="flex flex-wrap gap-2 items-center">
              {reviewAt - Date.parse(row.updated_at) >= 30 * 86400000 && (
                <p className="text-sm">
                  已滿 30 天未更新，請核對委託期限及價格。系統不會自動續約。
                </p>
              )}
              <Button
                variant="outline"
                disabled={busy || !!photoListing || editor !== undefined}
                onClick={() => {
                  const mode = row.transaction_type === "sale" ? "sale" : "rent";
                  if (
                    window.confirm(
                      "將「" +
                        row.title +
                        "」標記為" +
                        (mode === "sale" ? "已售" : "已租") +
                        "並下架？再次上架需重新確認授權。",
                    )
                  )
                    void change(row.id, false, row.updated_at, mode);
                }}
              >
                標記{row.transaction_type === "sale" ? "已售" : "已租"}
              </Button>
            </div>
          )}
          <Performance userId={userId} lid={row.id} />
          {row.status !== "published" && (
            <Button
              variant="outline"
              disabled={busy || !!photoListing || editor !== undefined}
              onClick={() => {
                declare("");
                setCopy(true);
                setEditor(row.id);
              }}
            >
              複製為新草稿
            </Button>
          )}
          {row.status !== "published" && (
            <Button
              variant="outline"
              disabled={photoBusy || busy || editor !== undefined}
              onClick={() => {
                declare("");
                setPhotoListing(row.id);
              }}
            >
              管理照片
            </Button>
          )}
          {row.status !== "published" && (
            <Button
              variant="outline"
              disabled={busy || !!photoListing || editor !== undefined}
              onClick={() => {
                declare("");
                setEditor(row.id);
              }}
            >
              編輯物件
            </Button>
          )}
          {row.status !== "published" && (
            <label className="flex items-start gap-3 rounded-xl bg-secondary p-3 text-sm leading-relaxed">
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0"
                checked={declaration === userId + row.id + row.updated_at}
                disabled={busy}
                onChange={(e) => declare(e.target.checked ? userId + row.id + row.updated_at : "")}
              />
              我已取得本物件刊登委託，文案、照片、格局圖與位置資訊均為自有或獲准在本站公開使用，並已保留授權憑證。不得擅自轉載其他網站資料。
            </label>
          )}
          <Button
            disabled={
              (row.status !== "published" && declaration !== userId + row.id + row.updated_at) ||
              photoListing !== null ||
              editor !== undefined ||
              busy ||
              (row.status !== "published" && allowance.remaining === 0)
            }
            onClick={() => void change(row.id, row.status !== "published", row.updated_at)}
          >
            {row.status === "published" ? "下架" : "上架"}
          </Button>
        </article>
      ))}
      <div className="flex items-center justify-between">
        <Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          上一頁
        </Button>
        <span>第 {page + 1} 頁</span>
        <Button
          variant="outline"
          disabled={(page + 1) * 20 >= filteredTotal || page >= 10000}
          onClick={() => setPage((p) => p + 1)}
        >
          下一頁
        </Button>
      </div>
    </div>
  );
}
