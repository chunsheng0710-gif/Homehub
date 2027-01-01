import { isTransientRead } from "@/lib/private-cache";
import { AdCase } from "../founder/AdReview";
import { PublishedEditor } from "./PublishedEditor";
import { ListingReference } from "@/components/property/ListingReference";
import { Camera } from "lucide-react";
import { Studio } from "./Studio";
import { Match } from "@/components/Match";
import { publishHint } from "@/lib/publication-check";
import { ratio } from "@/lib/member-picks";
import { closeListing } from "@/lib/insights.functions";
import { ListingShare } from "@/components/property/ListingShare";
import { useState, useEffect, lazy, Suspense } from "react";
const Workbench = lazy(() =>
  import("../agent-workbench/AgentWorkbenchEntry").then((m) => ({
    default: m.AgentWorkbenchEntry,
  })),
);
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

function PhotoTargets({
  userId,
  initial,
  choose,
}: {
  userId: string;
  initial: "draft" | "unlisted";
  choose: (id: string, title: string) => void;
}) {
  const [status, filter] = useState(initial);
  const [page, move] = useState(0);
  const query = useQuery(dashboardQuery(userId, status, page));
  return (
    <section aria-label="選擇上傳物件" className="space-y-3 rounded-2xl bg-secondary p-4">
      <h2 className="font-semibold">選擇上傳物件</h2>
      <div className="flex gap-2">
        {(["draft", "unlisted"] as const).map((f) => (
          <Button
            key={f}
            variant={status === f ? "default" : "outline"}
            aria-pressed={status === f}
            onClick={() => {
              filter(f);
              move(0);
            }}
          >
            {f === "draft" ? "選擇草稿" : "選擇已下架"}
          </Button>
        ))}
      </div>
      {query.isPending ? (
        <p role="status">載入物件中…</p>
      ) : query.isError ? (
        <Button onClick={() => void query.refetch()}>讀取失敗，重新載入物件</Button>
      ) : (
        <>
          {!query.data.rows.length && <p>這頁沒有可管理照片的物件。</p>}
          {query.data.rows.map((r) => (
            <button
              type="button"
              key={r.id}
              className="block w-full rounded-xl bg-background p-3 text-left hover:ring-2 focus-visible:ring-2"
              onClick={() => choose(r.id, r.title)}
            >
              <strong className="block break-all">{r.title}</strong>
              <span className="text-sm">
                {r.transaction_type === "sale" ? "買賣" : "租賃"} · NT$
                {r.price_twd.toLocaleString("zh-TW")} ·{" "}
                {r.photoCount === null ? "照片數待確認" : r.photoCount + " / 30 張"}
              </span>
            </button>
          ))}
          {(page > 0 || query.data.counts[status] > 20) && (
            <div className="flex justify-between">
              <Button disabled={!page} onClick={() => move(page - 1)}>
                前一批
              </Button>
              <Button
                disabled={(page + 1) * 20 >= query.data.counts[status] || page >= 10000}
                onClick={() => move(page + 1)}
              >
                下一批
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function ListingDashboard({
  userId,
  startNew = false,
}: {
  userId: string;
  startNew?: boolean;
}) {
  const [revision, revise] = useState("");
  const [focusId, focusRow] = useState("");
  const [issue, setIssue] = useState({ id: "", text: "" });
  const [declaration, declare] = useState("");
  const [sharing, setSharing] = useState("");
  const [work, openWork] = useState(false);
  const [showPro, setShowPro] = useState(false);
  const [status, setStatus] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const [reviewAt] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoListing, setPhotoListing] = useState<string | null>(null);
  const [copy, setCopy] = useState(false);
  const [editor, setEditor] = useState<string | null | undefined>(startNew ? null : undefined);
  useEffect(() => {
    if (startNew) setEditor(null);
  }, [startNew]);
  const navigate = useNavigate();
  function closeEditor() {
    setCopy(false);
    setEditor(undefined);
    if (startNew) void navigate({ to: "/agent", search: {}, replace: true });
  }
  const client = useQueryClient();
  const key = privateQueryKey("listing-dashboard", userId);
  const query = useQuery(dashboardQuery(userId, status, page));
  const [picking, pick] = useState(false);
  const [photoTitle, titlePhotos] = useState("");
  function openPhotos(id: string, title: string) {
    declare("");
    pick(false);
    focusRow("");
    titlePhotos(title);
    setPhotoListing(id);
  }
  useEffect(() => {
    if (!focusId || query.isFetching || query.isError) return;
    const target = document.getElementById("listing-" + focusId);
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
      focusRow("");
    }
  }, [focusId, query.data, query.isFetching, query.isError]);
  if (revision)
    return (
      <PublishedEditor
        key={userId + revision}
        expectedOwner={userId}
        lid={revision}
        facts={query.data?.rows.find((row) => row.id === revision)}
        close={(applied) => {
          if (applied) {
            toast.success("公開版本已更新");
            void invalidatePublicListings(client);
            void client.invalidateQueries({
              queryKey: [...privateQueryKey("insights", userId), revision],
            });
          }
          void client.invalidateQueries({ queryKey: key });
          focusRow(revision);
          revise("");
        }}
      />
    );
  if (query.isPending) return <p>載入房仲物件中…</p>;
  if (!query.data || (query.isError && (editor === undefined || !isTransientRead(query.error))))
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
    setIssue({ id: "", text: "" });
    try {
      const result = mode
        ? await closeListing({ data: { expectedOwner: userId, lid: id, version, mode } })
        : await changeListingPublication({
            data: publish
              ? {
                  listingId: id,
                  expectedOwner: userId,
                  publish: true,
                  rights: "mandate-signed-ad-v2",
                  version,
                }
              : { listingId: id, expectedOwner: userId, publish: false },
          });
      assertSessionOwner(userId, result.ownerId);
      if ("issue" in result && typeof result.issue === "string") {
        setIssue({ id, text: result.issue });
        return;
      }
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
          dashboardRetry={query.isError ? () => void query.refetch() : undefined}
          copy={copy}
          userId={userId}
          listingId={editor}
          onClose={() => {
            closeEditor();
            void client.invalidateQueries({ queryKey: key });
          }}
          onSaved={async (id) => {
            setPage(0);
            setStatus("all");
            declare("");
            focusRow(id);
            setIssue({ id: "", text: "" });
            closeEditor();
            await client.invalidateQueries({ queryKey: key });
          }}
        />
      )}
      {photoListing && (
        <div>
          <Button
            disabled={photoBusy}
            onClick={() => {
              focusRow(photoListing);
              setPhotoListing(null);
            }}
          >
            關閉照片管理
          </Button>
          <ListingPhotos
            onBusy={setPhotoBusy}
            key={photoListing}
            listingTitle={photoTitle}
            userId={userId}
            listingId={photoListing}
          />
        </div>
      )}
      {editor === undefined && !photoListing && (
        <div className="space-y-4">
          <Button variant="outline" aria-expanded={work} onClick={() => openWork(!work)}>
            {work ? "收合專業工作台" : "房仲專業工作台"}
          </Button>
          {work && (
            <Suspense fallback={<p role="status">讀取工作台…</p>}>
              <Workbench
                openListing={(id, filter, p) => {
                  setStatus(filter);
                  setPage(p);
                  focusRow(id);
                  openWork(false);
                }}
              />
            </Suspense>
          )}
        </div>
      )}
      <div id="agent-tools" className="av-anchor av-action-row">
        <Button variant="outline" onClick={() => setShowPro(!showPro)}>
          {showPro ? "關閉 Agent Pro" : "開啟 Agent Pro"}
        </Button>
        {editor === undefined && !photoListing && (
          <Button
            className="min-h-12 rounded-xl px-5"
            disabled={busy || photoBusy}
            aria-expanded={picking}
            onClick={() => {
              declare("");
              if (!counts.draft && !counts.unlisted) {
                pick(false);
                setEditor(null);
              } else pick(!picking);
            }}
          >
            <Camera aria-hidden="true" />
            {picking ? "取消選擇" : "上傳照片"}
          </Button>
        )}
        {editor === undefined && (
          <Button
            className="min-h-11 rounded-xl"
            disabled={!!photoListing || busy}
            onClick={() => {
              declare("");
              pick(false);
              setEditor(null);
            }}
          >
            新增物件
          </Button>
        )}
      </div>
      {picking && editor === undefined && !photoListing && !busy && (
        <PhotoTargets
          userId={userId}
          initial={counts.draft ? "draft" : "unlisted"}
          choose={openPhotos}
        />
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
        <label className="block text-sm">
          已使用額度 · {ratio(counts.published, allowance.limit) ?? "暫無適用比例"}
          <progress
            className="block w-full"
            max={Math.max(1, allowance.limit)}
            value={counts.published}
          />
        </label>
        <p className="text-sm">
          目前上架占全部物件 {ratio(counts.published, total) ?? "尚無物件"} · 含草稿與已下架物件
        </p>
        {counts.draft > 0 && (
          <Button
            variant="outline"
            disabled={busy || !!photoListing || editor !== undefined}
            onClick={() => {
              setStatus("draft");
              setPage(0);
              document.getElementById("agent-properties")?.scrollIntoView({ block: "start" });
            }}
          >
            繼續刊登 · {counts.draft} 件草稿
          </Button>
        )}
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
            disabled={!!photoListing}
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
        <article
          key={row.id}
          id={"listing-" + row.id}
          tabIndex={-1}
          className="av-anchor av-surface space-y-3 p-5 focus:ring-2 focus:ring-sky-500"
        >
          <h3 className="break-words font-semibold text-primary">{row.title}</h3>
          {row.status !== "published" && (
            <Button
              variant="outline"
              aria-label={row.photoCount === 0 ? "上傳照片及管理照片" : "管理照片"}
              className={
                row.photoCount === 0
                  ? "w-full min-h-20 flex-wrap rounded-xl border-dashed border-sky-500 bg-sky-500/10 text-primary"
                  : "min-h-11 rounded-xl"
              }
              disabled={photoBusy || busy || editor !== undefined || !!photoListing}
              onClick={() => openPhotos(row.id, row.title)}
            >
              <Camera aria-hidden="true" />
              {row.photoCount === 0 ? "上傳照片" : "管理照片"}{" "}
              {row.photoCount !== null && <span>{row.photoCount} / 30</span>}
            </Button>
          )}
          <p>
            {row.transaction_type === "sale" ? "買賣" : "租賃"}｜{labels[row.status]}｜ NT${" "}
            {row.price_twd.toLocaleString("zh-TW")}
            {row.transaction_type === "rent" ? "/月" : ""}｜{row.area_ping} 坪
          </p>
          <section aria-label="刊登檢查" className="rounded-xl bg-secondary p-3 text-sm space-y-2">
            <p className="font-semibold">
              {row.photoCount === null
                ? "照片數暫時無法確認"
                : row.photoCount === 0
                  ? "尚無就緒照片"
                  : "已備妥 " + row.photoCount + " 張照片"}
            </p>
            {row.status === "published" ? (
              row.visible === true ? (
                <Link
                  className="inline-block py-2 underline"
                  to="/property/$id"
                  params={{ id: row.id }}
                >
                  查看公開物件
                </Link>
              ) : (
                <p>
                  {row.visible === null
                    ? "公開狀態暫時無法確認"
                    : "尚未出現在公開清單，請先開啟「廣告署名與送審」核對簽章、效期與補件原因，再確認刊登資格。"}
                </p>
              )
            ) : (
              <>
                {row.photoCount === 0 && (
                  <p>建議使用「管理照片」加入獲授權的實景照，第一張為封面。</p>
                )}
                <p>
                  {publishHint(
                    allowance.active,
                    allowance.remaining,
                    editor !== undefined,
                    !!photoListing,
                    declaration === userId + row.id + row.updated_at,
                  )}
                </p>
              </>
            )}
            {issue.id === row.id && <p role="alert">{issue.text}</p>}
          </section>
          {row.status === "published" && (
            <Button
              disabled={busy || !!photoListing || editor !== undefined}
              onClick={() => {
                declare("");
                revise(row.id);
              }}
            >
              編輯上架物件
            </Button>
          )}
          {row.status === "published" && (
            <div className="rounded-xl bg-secondary px-3">
              <button
                type="button"
                aria-expanded={sharing === row.id}
                onClick={() => setSharing(sharing === row.id ? "" : row.id)}
                className="w-full text-left min-h-11 py-3 font-semibold"
              >
                分享物件與 QR 海報
              </button>
              {sharing === row.id && <ListingShare listingId={row.id} />}
              {row.visible === true && (
                <Studio key={row.id + row.updated_at} userId={userId} lid={row.id} />
              )}
              {row.visible === true && row.transaction_type === "sale" && (
                <Match key={userId + row.id} userId={userId} lid={row.id} />
              )}
            </div>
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
          <ListingReference id={row.id} />
          <AdCase key={userId + row.id + row.updated_at} lid={row.id} />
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
                autoComplete="off"
                name={"confirm-rights-" + row.id}
                className="mt-1 size-5 shrink-0"
                checked={declaration === userId + row.id + row.updated_at}
                disabled={busy}
                onChange={(e) => declare(e.target.checked ? userId + row.id + row.updated_at : "")}
              />
              我已取得本物件刊登委託，確認已簽訂有效委託契約，本版廣告稿已由經紀業指派的不動產經紀人簽章並留存。文案、照片、格局圖與位置資訊均為自有或獲准在本站公開使用，並已保留授權憑證。不得擅自轉載其他網站資料。
            </label>
          )}
          <p className="text-sm text-muted-foreground" role="status">
            {busy
              ? "處理中，請勿重複送出。"
              : photoListing !== null
                ? "請先完成照片管理。"
                : editor !== undefined
                  ? "請先儲存或關閉目前的編輯表單。"
                  : row.status === "published"
                    ? ""
                    : !allowance.remaining
                      ? "刊登額度已用完。"
                      : declaration !== userId + row.id + row.updated_at
                        ? "上架前請完成逐件審核並勾選本版授權聲明。"
                        : "上架時將再次核對本版廣告署名、資格與委託期限。"}
          </p>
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
        <Button
          variant="outline"
          disabled={!!photoListing || page === 0}
          onClick={() => setPage((p) => p - 1)}
        >
          上一頁
        </Button>
        <span>第 {page + 1} 頁</span>
        <Button
          variant="outline"
          disabled={!!photoListing || (page + 1) * 20 >= filteredTotal || page >= 10000}
          onClick={() => setPage((p) => p + 1)}
        >
          下一頁
        </Button>
      </div>
    </div>
  );
}

function dashboardQuery(userId: string, status: Filter, page: number) {
  return {
    queryKey: [...privateQueryKey("listing-dashboard", userId), status, page],
    queryFn: async () => {
      const data = await getListingDashboard({ data: { status, page } });
      assertSessionOwner(userId, data.ownerId);
      return data;
    },
    staleTime: 0,
    refetchInterval: 30000,
    retry: false,
  };
}
