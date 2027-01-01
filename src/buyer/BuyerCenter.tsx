import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/AuthProvider";
import { useMemberWorkspace } from "@/components/member/useMemberWorkspace";
import { getInquiries } from "@/lib/inquiries.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";
import { formatPrice, formatOptionalArea } from "@/lib/format";
import { DistrictSales } from "@/components/property/DistrictSales";
import { savedFilters } from "@/lib/member-workspace";
import type { PublicListing } from "@/lib/public-listings";
import { buyerWorkspace, type WorkspaceAction } from "./workspace.functions";
import {
  fields,
  fieldNames,
  choices,
  criterion,
  criterionLabel,
  criteriaSchema,
  parseNaturalLanguage,
  type Criterion,
  type Field,
} from "./search";
import { currentPublicHomes, runBuyerSearch } from "./public-search";
import {
  compareKeys,
  compareLabels,
  compareListings,
  defaultWeights,
  estimateBudget,
  emptyBudget,
  loanScenarios,
  publicCompareSummary,
  viewingChecklist,
  budgetSchema,
  type Budget,
  type HoldingAssumption,
} from "./decision";
import {
  newPlan,
  newEntry,
  deleteEntry,
  planSchema,
  statuses,
  notificationCheck,
  alertLabels,
  type Plan,
  type PlanDocument,
  type PlanEntry,
} from "./workspace";

const input =
  "block w-full min-h-11 min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base";
const panel = "av-surface min-w-0 space-y-4 rounded-2xl border p-4 sm:p-6";
const value = (n: number | null, suffix = "") =>
  n === null ? "未提供" : n.toLocaleString("zh-TW", { maximumFractionDigits: 2 }) + suffix;
const purposes = {
  self: "自住",
  family: "家庭換屋",
  investment: "資產規劃",
  other: "其他",
} as const;
const initialTabs = ["智慧找房", "購屋清單", "決策比較", "財務方案", "看房動態"] as const;
type Tab = (typeof initialTabs)[number];

export function BuyerCenter() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p role="status">確認登入身分中…</p>;
  if (!user)
    return (
      <p>
        請先
        <Link className="underline" to="/login">
          登入
        </Link>
        後使用買房計畫。
      </p>
    );
  return <OwnedBuyerCenter key={user.id} owner={user.id} />;
}
function OwnedBuyerCenter({ owner }: { owner: string }) {
  const q = useQuery({
    queryKey: privateQueryKey("buyer-plans", owner),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const r = await buyerWorkspace({ data: { expectedOwner: owner, action: { op: "read" } } });
      assertSessionOwner(owner, r.ownerId);
      return r.plans;
    },
  });
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [documents, setDocuments] = useState<PlanDocument[] | null>(null);
  const docs = documents ?? q.data ?? [];
  const current = docs.find((p) => p.id === selected) ?? docs[0];
  async function mutate(action: WorkspaceAction) {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    try {
      const r = await buyerWorkspace({ data: { expectedOwner: owner, action } });
      assertSessionOwner(owner, r.ownerId);
      setDocuments(r.plans);
      if (action.op === "create")
        setSelected(r.plans.find((p) => !docs.some((d) => d.id === p.id))?.id ?? "");
      setMessage(action.op === "delete" ? "已刪除計畫" : "已儲存");
      return true;
    } catch {
      setMessage("操作未確認成功。請保留草稿並重新讀取，確認版本後再試。");
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (q.isPending) return <p role="status">讀取私人買房計畫…</p>;
  if (q.isError && !documents)
    return (
      <div role="alert">
        無法讀取買房計畫，目前服務可能尚未啟用。
        <Button onClick={() => void q.refetch()}>重試</Button>
      </div>
    );
  return (
    <main className="mx-auto max-w-6xl min-w-0 space-y-5 px-3 py-6 pb-28 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">ARELVONI 寓序里</p>
        <h1 className="text-3xl font-bold tracking-tight">我的購屋決策中心</h1>
        <p>整理想看的房子、理解預算、比較差異。計畫與筆記不公開。</p>
      </header>
      <section className={panel}>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim())
              void mutate({ op: "create", payload: newPlan(name) }).then((ok) => {
                if (ok) setName("");
              });
          }}
        >
          <label className="flex-1 min-w-0">
            建立買房計畫
            <input
              className={input}
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：新竹自住計畫"
            />
          </label>
          <Button disabled={busy || docs.length >= 20}>建立計畫</Button>
        </form>
        {docs.length > 0 && (
          <label>
            目前計畫
            <select
              className={input}
              value={current?.id ?? ""}
              onChange={(e) => {
                if (window.confirm("切換計畫？尚未儲存的修改將不保留。"))
                  setSelected(e.target.value);
              }}
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.payload.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p role="status">{message}</p>
        {current && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (window.confirm("刪除整個私人計畫及其筆記？此操作無法復原。"))
                  void mutate({ op: "delete", id: current.id, version: current.version });
              }}
            >
              刪除計畫
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (window.confirm("重新讀取會放棄未儲存修改，是否繼續？"))
                  void q.refetch().then((r) => {
                    if (r.isSuccess) {
                      setDocuments(null);
                      setMessage("已重新讀取");
                    }
                  });
              }}
            >
              重新讀取
            </Button>
          </div>
        )}
      </section>
      {current ? (
        <PlanEditor
          key={current.id + ":" + current.version}
          owner={owner}
          document={current}
          busy={busy}
          save={async (p) => {
            await mutate({ op: "update", id: current.id, version: current.version, payload: p });
          }}
        />
      ) : (
        <p className={panel}>建立第一份計畫後，就能開始找房及比較。</p>
      )}
    </main>
  );
}
export function PlanEditor({
  owner,
  document,
  busy,
  save,
}: {
  owner: string;
  document: PlanDocument;
  busy: boolean;
  save: (p: Plan) => Promise<void>;
}) {
  const [plan, setPlan] = useState(document.payload);
  const [tab, setTab] = useState<Tab>("智慧找房");
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const { data: workspace, query: member } = useMemberWorkspace(owner);
  const inquiry = useQuery({
    ...publicFreshness,
    queryKey: privateQueryKey("buyer-inquiries", owner),
    queryFn: async () => {
      const r = await getInquiries({ data: { expectedOwner: owner, scope: "consumer" } });
      assertSessionOwner(owner, r.ownerId);
      return r;
    },
  });
  const observedIds = [...new Set(plan.entries.map((e) => e.listingId))];
  const visible = useQuery({
    ...publicFreshness,
    queryKey: [...privateQueryKey("buyer-homes", owner), observedIds],
    queryFn: () => currentPublicHomes(observedIds),
    enabled: observedIds.length > 0,
  });
  const homes = canDisplayPublicData(visible) ? (visible.data?.found ?? []) : [];
  const patch = (next: Plan) => {
    const check = planSchema.safeParse(next);
    if (check.success) {
      setPlan(check.data);
      setNotice("");
    } else setNotice(check.error.issues[0]?.message ?? "欄位不正確");
  };
  const add = (id: string) => {
    if (plan.entries.some((e) => e.listingId === id)) {
      setNotice("此物件已在計畫中");
      return;
    }
    if (plan.entries.length >= 100) {
      setNotice("此計畫最多 100 件物件");
      return;
    }
    setPlan({ ...plan, entries: [...plan.entries, newEntry(id)] });
    setNotice("已加入計畫，請儲存");
  };
  async function alerts() {
    if (!plan.notifications.enabled) return;
    setRefreshing(true);
    setNotice("");
    try {
      // Do not interpret omitted results (pagination, source error) as disappearance.
      const ids = [
        ...new Set([
          ...(workspace?.favorites.map((x) => x.reference.listing_id) ?? []),
          ...observedIds,
        ]),
      ];
      if (ids.length > 200 || !workspace || member.isError) throw new Error("收藏資料未完整讀取");
      const [fresh, search] = await Promise.all([
        currentPublicHomes(ids),
        plan.criteria.length ? runBuyerSearch(plan.criteria) : Promise.resolve(null),
      ]);
      if (search && !search.complete)
        throw new Error("僅取得部分搜尋結果，無法安全更新完整通知基準");
      patch(
        notificationCheck(
          plan,
          fresh.observations,
          search?.matches.map((r) => r.listing.id) ?? [],
          new Date().toISOString(),
        ),
      );
      setNotice("已檢查站內動態；請儲存紀錄。不會寄送外部訊息。");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "無法確認通知資料");
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 border-0 p-0">
      <section className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            計畫名稱
            <input
              className={input}
              maxLength={60}
              value={plan.name}
              onChange={(e) => setPlan({ ...plan, name: e.target.value })}
            />
          </label>
          <label>
            購屋目的
            <select
              className={input}
              value={plan.purpose}
              onChange={(e) => patch({ ...plan, purpose: e.target.value as Plan["purpose"] })}
            >
              {Object.entries(purposes).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Button
          disabled={busy || !planSchema.safeParse(plan).success}
          onClick={() => void save(plan)}
        >
          儲存私人計畫
        </Button>
        <p role="status">{notice}</p>
      </section>
      <nav aria-label="買房工具" className="flex flex-wrap gap-2">
        {initialTabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            className="rounded-xl border px-3 py-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "智慧找房" && (
        <SmartSearch
          owner={owner}
          criteria={plan.criteria}
          setCriteria={(criteria) =>
            patch({
              ...plan,
              criteria,
              notifications: {
                ...plan.notifications,
                lastCheck: null,
                observations: [],
                matchedIds: [],
              },
            })
          }
          add={add}
        />
      )}
      {tab === "購屋清單" && (
        <section className={panel}>
          <h2 className="text-xl font-bold">購屋清單與看房紀錄</h2>
          <p>從既有會員紀錄加入，不會重複建立收藏或預約。</p>
          {!workspace ? (
            <p>{member.isError ? "會員紀錄讀取失敗" : "讀取會員紀錄中…"}</p>
          ) : (
            <>
              <h3 className="font-semibold">收藏與最近瀏覽</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  ...new Map(
                    [...workspace.favorites, ...workspace.views]
                      .filter((x) => x.listing?.transaction_type === "sale")
                      .map((x) => [x.reference.listing_id, x.listing!]),
                  ).values(),
                ].map((l) => (
                  <div key={l.id} className="rounded-xl border p-3">
                    <p className="break-words">{l.title}</p>
                    <Button
                      variant="outline"
                      disabled={plan.entries.some((e) => e.listingId === l.id)}
                      onClick={() => add(l.id)}
                    >
                      加入計畫
                    </Button>
                  </div>
                ))}
              </div>
              <p>
                已儲存搜尋 {workspace.searches.length} 筆，前往
                <Link className="underline" to="/account" hash="saved-searches">
                  會員中心
                </Link>
                管理。
              </p>
              {workspace.searches
                .filter((s) => s.transaction_type === "sale")
                .map((s) => {
                  const f = savedFilters.safeParse(s.filters);
                  return (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl border p-3"
                    >
                      <span className="break-all">{s.label}</span>
                      <Button
                        variant="outline"
                        disabled={!f.success}
                        onClick={() => {
                          if (!f.success) return;
                          const next: Criterion[] = [];
                          const pairs = [
                            ["city", "city"],
                            ["district", "district"],
                            ["type", "type"],
                            ["minPrice", "minPrice"],
                            ["maxPrice", "maxPrice"],
                            ["minArea", "minArea"],
                            ["maxArea", "maxArea"],
                            ["beds", "beds"],
                          ] as const;
                          for (const [key, field] of pairs) {
                            const v = f.data[key];
                            if (v !== undefined) next.push(criterion(field, v));
                          }
                          if (!criteriaSchema.safeParse(next).success) {
                            setNotice("既有行政區別名或條件需手動確認");
                            return;
                          }
                          patch({
                            ...plan,
                            criteria: next,
                            notifications: {
                              ...plan.notifications,
                              lastCheck: null,
                              observations: [],
                              matchedIds: [],
                            },
                          });
                          if (f.data.q) setNotice("已帶入結構化條件；原搜尋文字請在智慧找房補充。");
                          setTab("智慧找房");
                        }}
                      >
                        帶入計畫條件
                      </Button>
                    </div>
                  );
                })}
            </>
          )}
          <h3 className="font-semibold">詢問／預約進度</h3>
          {canDisplayPublicData(inquiry) ? (
            inquiry.data?.inquiries.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3">
                <span className="break-all">
                  {i.listing_visible ? (
                    <Link to="/property/$id" params={{ id: i.listing_id }}>
                      查看公開物件
                    </Link>
                  ) : (
                    "物件目前不公開"
                  )}{" "}
                  ·{" "}
                  {i.booking?.status === "confirmed"
                    ? "已確認看房"
                    : i.booking
                      ? "看房申請"
                      : "已詢問"}
                </span>
                {i.listing_visible && (
                  <Button variant="outline" onClick={() => add(i.listing_id)}>
                    加入計畫
                  </Button>
                )}
              </div>
            ))
          ) : (
            <p>詢問資料尚未確認。</p>
          )}
          <Link className="underline" to="/account" hash="account-inquiries">
            管理既有預約（不代為聯絡）
          </Link>
          <h3 className="font-semibold">我的物件 · {plan.entries.length}</h3>
          {plan.entries.length === 0 && <p>尚未加入物件。請到智慧找房或收藏加入。</p>}
          {visible.isError && <p role="alert">物件公開狀態讀取失敗；不顯示舊物件資料。</p>}
          {[...plan.entries]
            .sort((a, b) => b.priority - a.priority)
            .map((e) => (
              <EntryCard
                key={e.listingId}
                entry={e}
                listing={homes.find((l) => l.id === e.listingId)}
                onChange={(next) =>
                  setPlan({
                    ...plan,
                    entries: plan.entries.map((e) => (e.listingId === next.listingId ? next : e)),
                  })
                }
                remove={() => {
                  if (window.confirm("刪除此物件的私人筆記與紀錄？請儲存確認。"))
                    patch(deleteEntry(plan, e.listingId));
                }}
              />
            ))}
          <h3 className="font-semibold">自訂分組</h3>
          <Button
            variant="outline"
            disabled={plan.lists.length >= 20}
            onClick={() => patch({ ...plan, lists: [...plan.lists, { name: "新清單", ids: [] }] })}
          >
            新增清單
          </Button>
          {plan.lists.map((l, i) => (
            <div className="space-y-2 rounded-xl border p-3" key={i}>
              <input
                aria-label="清單名稱"
                className={input}
                value={l.name}
                maxLength={40}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    lists: plan.lists.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                  })
                }
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {plan.entries.map((e) => (
                  <label key={e.listingId} className="flex gap-2 items-center min-h-11">
                    <input
                      type="checkbox"
                      checked={l.ids.includes(e.listingId)}
                      onChange={(v) =>
                        patch({
                          ...plan,
                          lists: plan.lists.map((x, j) =>
                            j === i
                              ? {
                                  ...x,
                                  ids: v.target.checked
                                    ? [...x.ids, e.listingId]
                                    : x.ids.filter((id) => id !== e.listingId),
                                }
                              : x,
                          ),
                        })
                      }
                    />
                    <span className="break-all">
                      {homes.find((h) => h.id === e.listingId)?.title ?? "未確認公開物件"}
                    </span>
                  </label>
                ))}
              </div>
              <Button
                variant="outline"
                onClick={() => patch({ ...plan, lists: plan.lists.filter((_, j) => j !== i) })}
              >
                移除清單
              </Button>
            </div>
          ))}
        </section>
      )}
      {tab === "決策比較" && (
        <section className={panel}>
          <h2 className="text-xl font-bold">進階購屋比較</h2>
          <p>選擇 2 至 4 件目前公開出售物件。缺漏項目不計零分，並展示權重與差異。</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {plan.entries.map((e) => (
              <label key={e.listingId} className="flex items-center gap-2 min-h-11">
                <input
                  type="checkbox"
                  checked={plan.compareIds.includes(e.listingId)}
                  disabled={!plan.compareIds.includes(e.listingId) && plan.compareIds.length >= 4}
                  onChange={(v) =>
                    patch({
                      ...plan,
                      compareIds: v.target.checked
                        ? [...plan.compareIds, e.listingId]
                        : plan.compareIds.filter((id) => id !== e.listingId),
                    })
                  }
                />
                <span className="break-words">
                  {homes.find((h) => h.id === e.listingId)?.title ?? "物件狀態未確認"}
                </span>
              </label>
            ))}
          </div>
          {homes.filter((h) => plan.compareIds.includes(h.id)).length >= 2 && (
            <PrivateAnswers
              entries={plan.entries}
              homes={homes.filter((h) => plan.compareIds.includes(h.id))}
            />
          )}
          <DecisionComparison
            rows={homes.filter((l) => plan.compareIds.includes(l.id))}
            selectedCount={plan.compareIds.length}
          />
        </section>
      )}
      {tab === "財務方案" && (
        <section className={panel}>
          <h2 className="text-xl font-bold">私人購屋預算</h2>
          <p>手動輸入金額，不連接銀行或聯徵。所有結果均為估算。</p>
          <Button
            variant="outline"
            disabled={plan.budgets.length >= 4}
            onClick={() =>
              patch({
                ...plan,
                budgets: [
                  ...plan.budgets,
                  { name: "方案 " + (plan.budgets.length + 1), value: emptyBudget() },
                ],
              })
            }
          >
            新增預算方案
          </Button>
          {plan.budgets.map((b, i) => (
            <BudgetEditor
              key={i}
              name={b.name}
              budget={b.value}
              change={(name, value) =>
                setPlan({
                  ...plan,
                  budgets: plan.budgets.map((x, j) => (j === i ? { name, value } : x)),
                })
              }
              remove={() => patch({ ...plan, budgets: plan.budgets.filter((_, j) => j !== i) })}
            />
          ))}
        </section>
      )}
      {tab === "看房動態" && (
        <section className={panel}>
          <h2 className="text-xl font-bold">看房動態與站內追蹤</h2>
          <p>目前為主動檢查模式。首次建立基準，不會發送 Email 或推播。</p>
          <label className="flex gap-2 min-h-11 items-center">
            <input
              type="checkbox"
              checked={plan.notifications.enabled}
              onChange={(e) =>
                patch({
                  ...plan,
                  notifications: {
                    ...plan.notifications,
                    enabled: e.target.checked,
                    lastCheck: null,
                    observations: [],
                    matchedIds: [],
                  },
                })
              }
            />
            開啟站內追蹤
          </label>
          <label>
            最短檢查間隔
            <select
              className={input}
              value={plan.notifications.intervalHours}
              onChange={(e) =>
                patch({
                  ...plan,
                  notifications: {
                    ...plan.notifications,
                    intervalHours: Number(e.target.value) as 1 | 24 | 168,
                  },
                })
              }
            >
              {[1, 24, 168].map((v) => (
                <option key={v} value={v}>
                  {v} 小時
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-3">
            {Object.entries(alertLabels).map(([key, label]) => (
              <label className="flex items-center gap-2 min-h-11" key={key}>
                <input
                  type="checkbox"
                  checked={plan.notifications.types.includes(key as keyof typeof alertLabels)}
                  onChange={(e) =>
                    patch({
                      ...plan,
                      notifications: {
                        ...plan.notifications,
                        types: e.target.checked
                          ? [...plan.notifications.types, key as keyof typeof alertLabels]
                          : plan.notifications.types.filter((t) => t !== key),
                      },
                    })
                  }
                />
                {label}
              </label>
            ))}
          </div>
          <Button
            disabled={refreshing || !plan.notifications.enabled}
            onClick={() => void alerts()}
          >
            檢查最新動態
          </Button>
          <p>
            上次檢查：
            {plan.notifications.lastCheck
              ? new Date(plan.notifications.lastCheck).toLocaleString("zh-TW")
              : "尚未建立基準"}
          </p>
          {plan.notifications.events.map((e) => (
            <div key={e.key} className="rounded-xl border p-3">
              <strong>{alertLabels[e.type]}</strong> · {new Date(e.at).toLocaleString("zh-TW")}
              <p>
                {e.type === "price" && homes.some((h) => h.id === e.listingId)
                  ? value(e.before, " 元") + " → " + value(e.after, " 元")
                  : ""}
              </p>
              <Link className="underline" to="/property/$id" params={{ id: e.listingId }}>
                確認物件狀態
              </Link>
            </div>
          ))}
          <h3 className="font-semibold">個人看房日期</h3>
          {plan.entries
            .filter((e) => e.visitDay)
            .sort((a, b) => (a.visitDay ?? "").localeCompare(b.visitDay ?? ""))
            .map((e) => (
              <p key={e.listingId}>
                {e.visitDay} · {homes.find((l) => l.id === e.listingId)?.title ?? "物件未確認"}
              </p>
            ))}
          <p>反向找房新需求板正在隔離驗證，法律與隱私審查前不開放。既有功能由平台主開發管理。</p>
        </section>
      )}
    </fieldset>
  );
}
export function SmartSearch({
  owner,
  criteria,
  setCriteria,
  add,
}: {
  owner: string;
  criteria: Criterion[];
  setCriteria: (c: Criterion[]) => void;
  add: (id: string) => void;
}) {
  const [raw, setRaw] = useState("");
  const [unresolved, setUnresolved] = useState<string[]>([]);
  const [field, setField] = useState<Field>("maxPrice");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [request, setRequest] = useState<Criterion[] | null>(null);
  const q = useQuery({
    ...publicFreshness,
    queryKey: [...privateQueryKey("buyer-search", owner), request],
    queryFn: () => runBuyerSearch(request ?? []),
    enabled: request !== null,
    refetchInterval: false,
  });
  const result = request !== null && canDisplayPublicData(q) ? q.data : null;
  function submit(next: Criterion[]) {
    const parsed = criteriaSchema.safeParse(next);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "條件不正確");
      return;
    }
    setCriteria(parsed.data);
    setRequest(null);
    setError("");
  }
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">智慧找房</h2>
      <label>
        用自己的話描述想找的房子
        <textarea
          className={input}
          rows={3}
          maxLength={300}
          placeholder="竹北四房、雙車位、5500萬以內、附近有學校"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
      </label>
      <Button
        onClick={() => {
          const p = parseNaturalLanguage(raw);
          submit(p.criteria);
          setUnresolved(p.unresolved);
        }}
      >
        解析搜尋條件
      </Button>
      {!!unresolved.length && (
        <ul className="space-y-1 rounded-xl bg-secondary p-3 text-sm">
          {unresolved.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {criteria.map((c) => (
          <div key={c.field} className="min-w-0 space-y-2 rounded-xl border p-3">
            <p className="font-semibold break-words">{criterionLabel(c)}</p>
            <label>
              要求程度
              <select
                className={input}
                value={c.required ? "required" : "preferred"}
                onChange={(e) =>
                  submit(
                    criteria.map((x) =>
                      x.field === c.field ? { ...x, required: e.target.value === "required" } : x,
                    ),
                  )
                }
              >
                <option value="required">必要條件</option>
                <option value="preferred">偏好</option>
              </select>
            </label>
            {!c.required && (
              <label>
                偏好權重 1–5
                <input
                  className={input}
                  type="number"
                  min="1"
                  max="5"
                  value={c.weight}
                  onChange={(e) =>
                    submit(
                      criteria.map((x) =>
                        x.field === c.field ? { ...x, weight: Number(e.target.value) } : x,
                      ),
                    )
                  }
                />
              </label>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setField(c.field);
                setDraft(String(c.value));
              }}
            >
              編輯數值
            </Button>{" "}
            <Button
              variant="ghost"
              onClick={() => submit(criteria.filter((x) => x.field !== c.field))}
            >
              移除
            </Button>
          </div>
        ))}
      </div>
      <form
        className="grid gap-2 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const prev = criteria.find((c) => c.field === field);
          submit([
            ...criteria.filter((c) => c.field !== field),
            {
              ...criterion(field, choices[field] ? draft : Number(draft), prev?.required ?? true),
              weight: prev?.weight ?? 3,
            },
          ]);
          setDraft("");
        }}
      >
        <label>
          新增／修改條件
          <select
            className={input}
            value={field}
            onChange={(e) => {
              setField(e.target.value as Field);
              setDraft("");
            }}
          >
            {fieldNames.map((k) => (
              <option key={k} value={k}>
                {fields[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          條件值
          {choices[field] ? (
            <select
              required
              className={input}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            >
              <option value="">選擇</option>
              {choices[field]?.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          ) : (
            <input
              required
              className={input}
              type="number"
              step="any"
              min="0"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          )}
        </label>
        <Button variant="outline" disabled={!draft}>
          套用條件
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        規則解析，不使用付費
        AI。房數為至少；學校距離以刊登者揭露為準；車位數量未揭露則不視為雙車位。
      </p>
      {error && <p role="alert">{error}</p>}
      <Button
        onClick={() => {
          if (request && JSON.stringify(request) === JSON.stringify(criteria)) void q.refetch();
          else setRequest([...criteria]);
        }}
      >
        搜尋真實公開房源
      </Button>
      {request && q.isFetching && <p role="status">正在核對公開房源…</p>}
      {request && q.isError && <p role="alert">房源查詢失敗，請重試；不顯示上次舊結果。</p>}
      {result && (
        <>
          <p role="status">
            已查詢 {result.scanned}／{result.total} 件候選房源（縣市、行政區及類型限制內）。
            {!result.complete && " 僅部分結果，請縮小範圍。"} 符合 {result.matches.length} 件。
          </p>
          {result.matches.length === 0 && (
            <div className="rounded-xl bg-secondary p-3 space-y-2">
              <p>
                目前查詢範圍沒有完全符合必要條件的物件。可手動放寬區域、建物類型或預算；不會自動更改要求。
              </p>
              {result.relaxations.map((r) => (
                <Button
                  key={r.criterion.field}
                  variant="outline"
                  onClick={() =>
                    submit(
                      criteria.map((c) =>
                        c.field === r.criterion.field ? { ...c, required: false } : c,
                      ),
                    )
                  }
                >
                  改成偏好：{fields[r.criterion.field]}（範圍內 {r.count} 件）
                </Button>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {result.matches.map((r) => (
              <SearchCard key={r.listing.id} item={r} add={add} />
            ))}
          </div>
          {!!result.needsConfirmation.length && (
            <>
              <h3 className="font-semibold">條件待確認（非完全符合）</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {result.needsConfirmation.map((r) => (
                  <SearchCard key={r.listing.id} item={r} add={add} />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
function SearchCard({
  item,
  add,
}: {
  item: ReturnType<typeof import("./search").rankListings>["matches"][number];
  add: (id: string) => void;
}) {
  const l = item.listing;
  return (
    <article className="min-w-0 rounded-xl border p-3 space-y-2">
      <Link
        to="/property/$id"
        params={{ id: l.id }}
        className="block font-bold break-words underline"
      >
        {l.title}
      </Link>
      <p>
        {l.city} {l.district} · {formatPrice(l.price_twd, l.transaction_type)} ·{" "}
        {formatOptionalArea(l.area_ping)}
      </p>
      <p>{item.score === null ? "未設定排序偏好" : "符合偏好權重 " + item.score + "%"}</p>
      <ul className="text-sm">
        {item.reasons.map((r) => (
          <li key={r.criterion.field}>
            {criterionLabel(r.criterion)}：
            {r.state === "match" ? "符合" : r.state === "miss" ? "不符" : "待確認"}
          </li>
        ))}
      </ul>
      <Button variant="outline" onClick={() => add(l.id)}>
        加入買房計畫
      </Button>
    </article>
  );
}
function PrivateAnswers({ entries, homes }: { entries: PlanEntry[]; homes: PublicListing[] }) {
  const all = homes.map((h) => ({
    h,
    items: entries.find((e) => e.listingId === h.id)?.visitQuestions ?? [],
  }));
  const labels = [
    ...new Set(all.flatMap((row) => row.items.map((q) => q.question.trim()).filter(Boolean))),
  ];
  if (!labels.length) return null;
  return (
    <details className="rounded-xl bg-secondary p-3">
      <summary className="cursor-pointer font-semibold">看房答案差異 · 僅自己可見</summary>
      {labels.map((q) => (
        <section className="mt-4 break-words" key={q}>
          <h4 className="font-semibold">{q}</h4>
          {all.map(({ h, items }) => (
            <p className="py-1" key={h.id}>
              {h.title} ｜{" "}
              {items
                .filter((i) => i.question.trim() === q)
                .map((i) => i.answer.trim())
                .filter(Boolean)
                .join("、") || "待詢問"}
            </p>
          ))}
        </section>
      ))}
    </details>
  );
}
function EntryCard({
  entry: e,
  listing,
  onChange,
  remove,
}: {
  entry: PlanEntry;
  listing: PublicListing | undefined;
  onChange: (e: PlanEntry) => void;
  remove: () => void;
}) {
  const qa = e.visitQuestions ?? [];
  const [tagDraft, setTagDraft] = useState(e.tags.join("、"));
  return (
    <article className="rounded-xl border p-3 space-y-3">
      <h3 className="font-bold break-words">
        {listing ? (
          <Link to="/property/$id" params={{ id: listing.id }} className="underline">
            {listing.title}
          </Link>
        ) : (
          "目前無法確認公開狀態"
        )}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          進度
          <select
            className={input}
            value={e.status}
            onChange={(v) => onChange({ ...e, status: v.target.value as PlanEntry["status"] })}
          >
            {Object.entries(statuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          優先順序（5 最高）
          <input
            className={input}
            type="number"
            min="1"
            max="5"
            value={e.priority}
            onChange={(v) => onChange({ ...e, priority: Number(v.target.value) })}
          />
        </label>
        <label>
          個人看房日期
          <input
            className={input}
            type="date"
            value={e.visitDay ?? ""}
            onChange={(v) => onChange({ ...e, visitDay: v.target.value || null })}
          />
        </label>
        <label>
          看房後評價
          <select
            className={input}
            value={e.rating ?? ""}
            onChange={(v) =>
              onChange({ ...e, rating: v.target.value ? Number(v.target.value) : null })
            }
          >
            <option value="">未評價</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        私人標籤（頓號分隔）
        <input
          className={input}
          value={tagDraft}
          onChange={(v) => {
            setTagDraft(v.target.value);
            onChange({
              ...e,
              tags: v.target.value
                .split("、")
                .map((t) => t.trim())
                .filter(Boolean)
                .slice(0, 10)
                .map((t) => t.slice(0, 24)),
            });
          }}
        />
      </label>
      <details className="space-y-2">
        <summary className="min-h-11 cursor-pointer font-semibold">
          私人看房問答 · {qa.length}/12
        </summary>
        <p className="text-sm">
          記下房仲答覆，請勿填入個資。儲存計畫後可在決策比較對照同名問題。答案不會加入公開摘要。
        </p>
        {qa.map((item, i) => (
          <div className="space-y-2 rounded-lg bg-secondary p-3" key={i}>
            <label className="block">
              問題 {i + 1}
              <input
                className="block w-full rounded-lg bg-background p-2"
                maxLength={100}
                value={item.question}
                onChange={(v) =>
                  onChange({
                    ...e,
                    visitQuestions: qa.map((q, j) =>
                      j === i ? { ...q, question: v.target.value } : q,
                    ),
                  })
                }
              />
            </label>
            <label className="block">
              答覆 {i + 1}
              <textarea
                className="block w-full rounded-lg bg-background p-2"
                maxLength={300}
                value={item.answer}
                onChange={(v) =>
                  onChange({
                    ...e,
                    visitQuestions: qa.map((q, j) =>
                      j === i ? { ...q, answer: v.target.value } : q,
                    ),
                  })
                }
              />
            </label>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!item.answer || window.confirm("移除此題和答覆？"))
                  onChange({ ...e, visitQuestions: qa.filter((_, j) => i !== j) });
              }}
            >
              移除此題
            </Button>
          </div>
        ))}
        {qa.length < 12 && (
          <div className="flex flex-wrap gap-2">
            {["漏水與修繕", "權狀與持分", "交屋與費用", ""]
              .filter((t) => !t || !qa.some((q) => q.question.trim() === t))
              .map((t) => (
                <Button
                  type="button"
                  key={t}
                  variant="outline"
                  onClick={() =>
                    onChange({ ...e, visitQuestions: [...qa, { question: t, answer: "" }] })
                  }
                >
                  {t || "自訂問題"}
                </Button>
              ))}
          </div>
        )}
      </details>
      <label>
        私人看房筆記
        <textarea
          className={input}
          rows={4}
          maxLength={2000}
          value={e.note}
          onChange={(v) => onChange({ ...e, note: v.target.value })}
        />
      </label>
      <Button variant="outline" onClick={() => onChange({ ...e, note: "" })}>
        清空筆記
      </Button>
      {listing && (
        <details>
          <summary className="cursor-pointer py-3">看房前確認清單</summary>
          <p className="text-sm">僅供輔助，須核對契約、說明書及專業文件。</p>
          {viewingChecklist(listing).map((i, index) => (
            <label className="flex items-start gap-2 py-2" key={i.key + index}>
              <input
                type="checkbox"
                checked={e.checked.includes(i.key)}
                onChange={(v) =>
                  onChange({
                    ...e,
                    checked: v.target.checked
                      ? [...e.checked, i.key]
                      : e.checked.filter((k) => k !== i.key),
                  })
                }
              />
              <span>
                {i.category}｜{i.question}
              </span>
            </label>
          ))}
        </details>
      )}
      <Button variant="outline" onClick={remove}>
        移除物件與私人紀錄
      </Button>
    </article>
  );
}
export function DecisionComparison({
  rows,
  selectedCount,
}: {
  rows: PublicListing[];
  selectedCount: number;
}) {
  const [weights, setWeights] = useState(defaultWeights);
  const [holding, setHolding] = useState<HoldingAssumption>({
    loanRatio: 0.8,
    annualRate: 2.5,
    years: 30,
    graceMonths: 0,
    otherMonthly: null,
  });
  const [share, setShare] = useState({ text: "", version: "" });
  const [problem, setProblem] = useState("");
  const version = JSON.stringify(rows.map((x) => [x.id, x.updated_at, x.ad_credit]));
  async function generate() {
    setShare({ text: "", version: "" });
    setProblem("正在確認公開狀態…");
    try {
      const { found } = await currentPublicHomes(rows.map((x) => x.id));
      if (
        found.length !== rows.length ||
        JSON.stringify(found.map((x) => [x.id, x.updated_at, x.ad_credit])) !== version
      )
        throw Error();
      setShare({ text: publicCompareSummary(found), version });
      setProblem("");
    } catch {
      setProblem("無法確認最新署名或物件已變更，請重新整理。");
    }
  }
  if (rows.length < 2 || rows.length > 4 || rows.length !== selectedCount)
    return <p>請選擇 2 至 4 件已確認公開的出售物件；停售及查詢失敗的物件不列入。</p>;
  const result = compareListings(rows, weights, holding);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        {compareKeys.map((k) => (
          <label key={k}>
            {compareLabels[k]}權重（0–5）
            <input
              className={input}
              type="range"
              min="0"
              max="5"
              value={weights[k]}
              onChange={(e) => setWeights({ ...weights, [k]: Number(e.target.value) })}
            />
            {weights[k]}
          </label>
        ))}
      </div>
      <p>
        單價以總價／總坪數計，未分拆車位。月持有成本包含本息（寬限期後首月）、已揭露管理費及自行填寫其他開銷；缺任何數值即未提供。
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        <label>
          貸款成數（%）
          <input
            type="number"
            className={input}
            min="0"
            max="100"
            value={holding.loanRatio * 100}
            onChange={(e) => setHolding({ ...holding, loanRatio: Number(e.target.value) / 100 })}
          />
        </label>
        <label>
          利率（%）
          <input
            type="number"
            className={input}
            step="0.1"
            min="0"
            value={holding.annualRate}
            onChange={(e) => setHolding({ ...holding, annualRate: Number(e.target.value) })}
          />
        </label>
        <label>
          其他月支出（元，留白表示未知）
          <input
            type="number"
            className={input}
            min="0"
            value={holding.otherMonthly ?? ""}
            onChange={(e) =>
              setHolding({
                ...holding,
                otherMonthly: e.target.value === "" ? null : Number(e.target.value),
              })
            }
          />
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {result.map((r) => (
          <article className="min-w-0 rounded-xl border p-4 space-y-2" key={r.listing.id}>
            <h3 className="break-words font-bold">{r.listing.title}</h3>
            <p className="text-2xl font-bold">
              {r.score === null ? "不可計分" : r.score + "／100"}
            </p>
            <dl className="space-y-2">
              {compareKeys.map((k) => (
                <div className="flex justify-between gap-3" key={k}>
                  <dt>{compareLabels[k]}</dt>
                  <dd className="text-right">
                    {value(r.facts[k], k === "disclosure" ? "%" : "")}
                    {r.dimensions.find((d) => d.key === k)?.best ? " · 相對較佳" : ""}
                  </dd>
                </div>
              ))}
              <div>
                樓層：{value(r.facts.floor)}／{value(r.facts.totalFloors)}
              </div>
              <div>
                車位：
                {r.facts.parking === null
                  ? "未提供"
                  : r.facts.parking
                    ? "有車位（數量待確認）"
                    : "無"}
              </div>
            </dl>
            <p>相對優勢：{r.pros.join("、") || "無明顯差異"}</p>
            <p>相對劣勢：{r.cons.join("、") || "無明顯差異"}</p>
            <p>不計分項：{r.omitted.map((k) => compareLabels[k]).join("、") || "無"}</p>
            <p className="text-sm">
              待確認：{r.facts.unknown.join("、") || "無"}。實價參考請於
              <Link className="underline" to="/property/$id" params={{ id: r.listing.id }}>
                物件詳情
              </Link>
              查閱現有行情。
            </p>
            <details>
              <summary className="cursor-pointer min-h-11 py-3">區域實價參考</summary>
              <DistrictSales city={r.listing.city} district={r.listing.district} />
            </details>
          </article>
        ))}
      </div>
      <p className="text-sm">
        採相對最小最大值正規化，全部物件皆知的欄位才計分；同值同分。此分數非鑑價或購屋建議。
      </p>
      <Button variant="outline" onClick={() => void generate()}>
        產生公開比較摘要
      </Button>
      {problem && <p role="status">{problem}</p>}
      {share.text && share.version === version && (
        <textarea
          readOnly
          className={input}
          rows={6}
          value={share.text}
          aria-label="公開比較摘要"
        />
      )}
    </div>
  );
}
function BudgetEditor({
  name,
  budget: b,
  change,
  remove,
}: {
  name: string;
  budget: Budget;
  change: (name: string, value: Budget) => void;
  remove: () => void;
}) {
  const parsed = budgetSchema.safeParse(b);
  const result = parsed.success ? estimateBudget(parsed.data) : null;
  const numericFields = [
    ["price", "房屋總價"],
    ["totalBudget", "購屋總預算"],
    ["cashAvailable", "可準備現金"],
    ["emergencyReserve", "保留緊急預備金"],
    ["monthlyLimit", "每月支出上限"],
    ["downPayment", "頭期款"],
    ["annualRate", "利率（%）"],
    ["years", "年期（年）"],
    ["graceMonths", "寬限期（月）"],
  ] as const;
  const scenarios = parsed.success
    ? loanScenarios(parsed.data, [
        { annualRate: Math.min(100, b.annualRate + 0.5) },
        { downPayment: Math.min(b.price, b.downPayment + b.price * 0.1) },
        { graceMonths: 0 },
      ])
    : [];
  return (
    <article className="rounded-xl border p-3 space-y-3">
      <label>
        方案名稱
        <input
          className={input}
          maxLength={40}
          value={name}
          onChange={(e) => change(e.target.value, b)}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {numericFields.map(([k, label]) => (
          <label key={k}>
            {label}
            {["annualRate", "years", "graceMonths"].includes(k) ? "" : "（元）"}
            <input
              className={input}
              type="number"
              min="0"
              step={k === "annualRate" ? 0.1 : 1}
              value={b[k]}
              onChange={(e) => change(name, { ...b, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <label>
        貸款償還方式
        <select
          className={input}
          value={b.method}
          onChange={(e) => change(name, { ...b, method: e.target.value as Budget["method"] })}
        >
          <option value="annuity">本息平均攤還</option>
          <option value="principal">本金平均攤還</option>
        </select>
      </label>
      {(["monthly", "upfront"] as const).map((k) => (
        <div className="space-y-2" key={k}>
          <h3 className="font-semibold">
            {k === "monthly"
              ? "每月費用（管理費、稅費、保險、維修）"
              : "一次性費用（裝潢、交屋、稅費等）"}
          </h3>
          <Button
            variant="outline"
            disabled={b[k].length >= 20}
            onClick={() => change(name, { ...b, [k]: [...b[k], { label: "自訂項目", amount: 0 }] })}
          >
            新增費用
          </Button>
          {b[k].map((x, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-3">
              <input
                aria-label="費用名稱"
                className={input}
                value={x.label}
                maxLength={40}
                onChange={(e) =>
                  change(name, {
                    ...b,
                    [k]: b[k].map((v, j) => (j === i ? { ...v, label: e.target.value } : v)),
                  })
                }
              />
              <input
                aria-label="費用金額（元）"
                className={input}
                type="number"
                min="0"
                value={x.amount}
                onChange={(e) =>
                  change(name, {
                    ...b,
                    [k]: b[k].map((v, j) =>
                      j === i ? { ...v, amount: Number(e.target.value) } : v,
                    ),
                  })
                }
              />
              <Button
                variant="ghost"
                onClick={() => change(name, { ...b, [k]: b[k].filter((_, j) => j !== i) })}
              >
                刪除
              </Button>
            </div>
          ))}
        </div>
      ))}
      {result ? (
        <div className="rounded-xl bg-secondary p-3 space-y-2">
          <p>寬限期後首月估算</p>
          <strong className="text-2xl">{value(result.monthly, " 元")}</strong>
          <p>
            最高月支出 {value(result.peakMonthly, " 元")} · 所需現金{" "}
            {value(result.initialCash, " 元")}
          </p>
          <p>
            含預備金現金餘額 {value(result.cashGap, " 元")} · 預算餘額{" "}
            {value(result.budgetGap, " 元")} · 每月餘額 {value(result.monthlyGap, " 元")}
          </p>
          {result.graceMonthly !== null && <p>寬限期內 {value(result.graceMonthly, " 元")}／月</p>}
          {scenarios.map((s, i) => (
            <p key={i}>
              {["目前方案", "利率 +0.5 個百分點", "多付總價 10% 頭期款", "無寬限期"][i]}：
              {value(s.monthly, " 元/月")} · 利息合計 {value(s.totalInterest, " 元")}
            </p>
          ))}
          <p className="text-sm">
            未填費用不包含在估算內。不是銀行核貸承諾，不提供實際稅金或保險報價。
          </p>
        </div>
      ) : (
        <p role="alert">請確認預算、貸款及費用的有效數字。</p>
      )}
      <Button variant="outline" onClick={remove}>
        刪除方案
      </Button>
    </article>
  );
}
