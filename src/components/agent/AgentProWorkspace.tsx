import { followWindow } from "@/lib/quick-replies";
import { ContactEditor } from "./ContactEditor";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Tables } from "@/integrations/supabase/types";
import {
  agentCardUrl,
  cardFields,
  clientAction,
  crmStages,
  crmStageLabels,
  taipeiToday,
} from "@/lib/agent-pro";
import {
  changeAgentProClient,
  getAgentProWorkspace,
  saveAgentProCard,
} from "@/lib/agent-pro.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";

const fieldClass = "min-h-11 w-full rounded-lg border bg-background px-3 text-base";
const buttonClass = "min-h-11 rounded-lg border px-4 py-2 font-medium disabled:opacity-50";

export function AgentProWorkspace({ userId }: { userId: string }) {
  const [period, selectPeriod] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [prioritize, setPrioritize] = useState(false);
  const [page, setPage] = useState(0);
  const cache = useQueryClient();
  const key = privateQueryKey("agent-pro", userId);
  const query = useQuery({
    queryKey: [...key, page],
    queryFn: async () => {
      const result = await getAgentProWorkspace({ data: { expectedOwner: userId, page } });
      assertSessionOwner(userId, result.ownerId);
      return result;
    },
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 30000,
    retry: false,
  });
  if (query.isError)
    return <p role="alert">暫時無法讀取 Agent Pro，請確認功能已開放及房仲資格。</p>;
  if (query.isPending || !query.data) return <p>載入 Agent Pro 中…</p>;
  const { card, clients, total } = query.data;
  const today = taipeiToday();
  const isDue = (row: (typeof clients)[number]) =>
    Boolean(row.follow_up_on && row.follow_up_on <= today && row.stage !== "closed");
  const ordered = prioritize
    ? [...clients].sort(
        (a, b) =>
          Number(isDue(b)) - Number(isDue(a)) ||
          (isDue(a) && isDue(b) ? String(a.follow_up_on).localeCompare(String(b.follow_up_on)) : 0),
      )
    : clients;
  const visibleClients = period
    ? ordered.filter((c) => followWindow(c.follow_up_on, c.stage, today) === period)
    : dueOnly
      ? ordered.filter(isDue)
      : ordered;
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  return (
    <section className="min-w-0 space-y-6">
      <section className="av-surface space-y-4 p-5">
        <h2 className="text-xl font-semibold">CRM 2.0 客戶管理</h2>
        <p className="text-sm text-muted-foreground">
          只記錄已取得同意的客戶。回訪日期是後台提醒，不會自動發送訊息。
        </p>

        {clients.length > 0 && (
          <section aria-label="本頁回訪" className="space-y-2">
            <p className="text-sm">本頁回訪 · 台灣時間 {today}，再點一次顯示全部</p>
            <div className="grid grid-cols-3 gap-1">
              {(["逾期", "今天", "未來七天"] as const).map((p) => (
                <button
                  key={p}
                  className="rounded-xl bg-secondary p-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  type="button"
                  aria-pressed={period === p}
                  onClick={() => {
                    setDueOnly(false);
                    selectPeriod(period === p ? "" : p);
                  }}
                >
                  {p}
                  <strong className="block text-xl">
                    {
                      clients.filter((c) => followWindow(c.follow_up_on, c.stage, today) === p)
                        .length
                    }
                  </strong>
                </button>
              ))}
            </div>
            {period && !visibleClients.length && <p role="status">本頁沒有符合的回訪。</p>}
          </section>
        )}
        {clients.length === 0 && <p>目前沒有客戶資料。</p>}
        {clients.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-secondary p-3">
            <button
              type="button"
              className={
                buttonClass + " aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              }
              aria-pressed={dueOnly}
              onClick={() => {
                selectPeriod("");
                setDueOnly(!dueOnly);
              }}
            >
              只看到期
            </button>
            <span className="font-semibold">本頁待回訪 {clients.filter(isDue).length} 位</span>
            <button
              type="button"
              aria-pressed={prioritize}
              className={
                buttonClass + " aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              }
              onClick={() => setPrioritize(!prioritize)}
            >
              待回訪優先
            </button>
          </div>
        )}
        {dueOnly && clients.length > 0 && !visibleClients.length && (
          <p role="status">本頁沒有到期的回訪。可切換至全部客戶或下一頁。</p>
        )}
        {visibleClients.map((row) => (
          <ClientEditor key={row.id} userId={userId} row={row} refresh={refresh} />
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className={buttonClass} disabled={page === 0} onClick={() => setPage(page - 1)}>
            上一頁
          </button>
          <span>
            共 {total} 位｜第 {page + 1} 頁
          </span>
          <button
            className={buttonClass}
            disabled={(page + 1) * 20 >= total}
            onClick={() => setPage(page + 1)}
          >
            下一頁
          </button>
        </div>
        <ClientEditor key="new" userId={userId} row={null} refresh={refresh} />
      </section>
      <CardEditor key={card?.card_id ?? "new"} userId={userId} card={card} refresh={refresh} />
    </section>
  );
}

function CardEditor({
  preview = false,
  userId,
  card,
  refresh,
}: {
  userId: string;
  preview?: boolean;
  card: Tables<"agent_pro_cards"> | null;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview || busy) return;
    const form = new FormData(event.currentTarget);
    const parsed = cardFields.safeParse({
      public_name: form.get("public_name"),
      bio: form.get("bio"),
      opted_in: form.has("opted_in"),
      show_listings: form.has("show_listings"),
    });
    if (!parsed.success) {
      setStatus("請確認名片欄位。");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const result = await saveAgentProCard({
        data: { expectedOwner: userId, fields: parsed.data },
      });
      assertSessionOwner(userId, result.ownerId);
      await refresh();
      setStatus("已儲存。公開狀態仍取決於有效資格與同意。");
    } catch {
      setStatus("儲存失敗。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="av-surface space-y-3 p-5" onSubmit={(e) => void save(e)}>
      <h2 className="text-xl font-semibold">個人網站與數位名片</h2>
      <p className="text-sm text-muted-foreground">
        公開姓名、介紹及經紀業名稱；不自動公開申請表中的電話或電子郵件。請勿填入第三方個資。
      </p>
      <fieldset disabled={busy} className="space-y-3">
        <label className="block">
          公開姓名
          <input
            name="public_name"
            className={fieldClass}
            required
            maxLength={50}
            defaultValue={card?.public_name ?? ""}
          />
        </label>
        <label className="block">
          公開介紹
          <textarea
            name="bio"
            className={fieldClass}
            maxLength={500}
            defaultValue={card?.bio ?? ""}
          />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="opted_in" defaultChecked={card?.opted_in ?? false} />
          同意公開名片及經紀業名稱，取消勾選可撤下
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            name="show_listings"
            defaultChecked={card?.show_listings ?? false}
          />
          同意顯示已公開授權物件
        </label>
        <button className={buttonClass} type="submit" disabled={preview}>
          {preview ? "儲存名片設定（預覽停用）" : "儲存名片設定"}
        </button>
      </fieldset>
      {card && !preview && card.opted_in && <ContactEditor userId={userId} cid={card.card_id} />}
      {card && !preview && (
        <a
          className="block break-all underline"
          href={agentCardUrl(card.card_id)}
          target="_blank"
          rel="noreferrer"
        >
          查看名片連結（仍須確認公開資格）
        </a>
      )}
      {status && <p role="status">{status}</p>}
    </form>
  );
}

function ClientEditor({
  preview = false,
  userId,
  row,
  refresh,
}: {
  userId: string;
  preview?: boolean;
  row: Tables<"agent_pro_clients"> | null;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview || busy) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    const fields = {
      client_label: form.get("client_label"),
      needs: form.get("needs"),
      stage: form.get("stage"),
      follow_up_on: form.get("follow_up_on") || null,
      notes: form.get("notes"),
    };
    const parsed = clientAction.safeParse(
      row
        ? { expectedOwner: userId, action: "update", id: row.id, fields }
        : { expectedOwner: userId, action: "create", fields, consent: form.has("consent") },
    );
    if (!parsed.success) {
      setStatus("請確認客戶資料、日期及同意。");
      return;
    }
    setBusy(true);
    try {
      const result = await changeAgentProClient({ data: parsed.data });
      assertSessionOwner(userId, result.ownerId);
      if (!row) element.reset();
      await refresh();
      setStatus("客戶資料已儲存。");
    } catch {
      setStatus("儲存失敗。");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (preview || !row || !deleting || busy) return;
    setBusy(true);
    try {
      const result = await changeAgentProClient({
        data: { expectedOwner: userId, action: "delete", id: row.id },
      });
      assertSessionOwner(userId, result.ownerId);
      await refresh();
    } catch {
      setStatus("刪除失敗。");
    } finally {
      setBusy(false);
      setDeleting(false);
    }
  }
  const due = row?.follow_up_on && row.follow_up_on <= taipeiToday() && row.stage !== "closed";
  return (
    <form onSubmit={(e) => void save(e)} className="av-review-row space-y-3 p-4">
      <h3 className="break-words font-semibold">{row?.client_label ?? "新增客戶"}</h3>
      {due && <p role="status">回訪日期已到，請確認客戶需求。</p>}
      <fieldset disabled={busy} className="space-y-3">
        <label className="block">
          客戶稱呼
          <input
            name="client_label"
            required
            maxLength={80}
            defaultValue={row?.client_label ?? ""}
            className={fieldClass}
          />
        </label>
        <label className="block">
          需求
          <textarea
            name="needs"
            maxLength={2000}
            defaultValue={row?.needs ?? ""}
            className={fieldClass}
          />
        </label>
        <label className="block">
          進度
          <select name="stage" defaultValue={row?.stage ?? "new"} className={fieldClass}>
            {crmStages.map((stage) => (
              <option key={stage} value={stage}>
                {crmStageLabels[stage]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          回訪日期
          <input
            name="follow_up_on"
            type="date"
            defaultValue={row?.follow_up_on ?? ""}
            className={fieldClass}
          />
        </label>
        <label className="block">
          私人備註
          <textarea
            name="notes"
            maxLength={2000}
            defaultValue={row?.notes ?? ""}
            className={fieldClass}
          />
        </label>
        {!row && (
          <label className="flex items-start gap-2">
            <input name="consent" type="checkbox" required />
            已取得客戶同意，僅用於本次房產服務
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonClass} disabled={preview}>
            {row ? "儲存修改" : "新增客戶"}
          </button>
          {row && (
            <button
              type="button"
              className={buttonClass}
              disabled={preview}
              onClick={() => setDeleting(!deleting)}
            >
              刪除客戶
            </button>
          )}
          {deleting && !preview && (
            <button type="button" className={buttonClass} onClick={() => void remove()}>
              確認永久刪除
            </button>
          )}
        </div>
      </fieldset>
      {status && <p role="status">{status}</p>}
    </form>
  );
}

/** Local-only form preview: no queries, no actual customer or qualification records. */
export function AgentProWorkspacePreview({ userId }: { userId: string }) {
  const refresh = () => Promise.resolve();
  const example: Tables<"agent_pro_clients"> = {
    id: "00000000-0000-4000-8000-000000000002",
    owner_id: userId,
    client_label: "【預覽示意】客戶",
    needs: "住宅搜尋示意",
    stage: "new",
    follow_up_on: null,
    notes: "僅為本機介面示例，不是真實客戶。",
    consent_confirmed: false,
    consent_at: "2000-01-01T00:00:00Z",
    created_at: "2000-01-01T00:00:00Z",
  };
  return (
    <section className="min-w-0 space-y-6">
      <p className="text-sm text-muted-foreground">以下欄位可試填，但不會保存、公開或傳送。</p>
      <CardEditor preview userId={userId} card={null} refresh={refresh} />
      <section className="av-surface space-y-4 p-5">
        <h2 className="text-xl font-semibold">CRM 2.0 客戶管理</h2>
        <p className="text-sm text-muted-foreground">新增、編輯及回訪提醒介面，僅供預覽。</p>
        <ClientEditor preview userId={userId} row={null} refresh={refresh} />
        <ClientEditor preview userId={userId} row={example} refresh={refresh} />
        <p className="text-sm">共 1 位示意客戶｜第 1 頁</p>
      </section>
    </section>
  );
}
