import { phrases } from "@/lib/quick-replies";
import { ViewingControls, ViewingCalendar } from "./ViewingCalendar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { inquiryTransitions, type InquiryScope, type InquiryStatus } from "@/lib/inquiries";
import { getInquiries, updateInquiry, sendReply } from "@/lib/inquiries.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

const statuses = { new: "新詢問", read: "已讀", closed: "已結案", withdrawn: "已撤回" } as const;
const actions = { new: "新詢問", read: "標為已讀", closed: "結案", withdrawn: "撤回詢問" };

export function InquiryWorkspace({ userId, scope }: { userId: string; scope: InquiryScope }) {
  const client = useQueryClient();
  const key = privateQueryKey("inquiries-" + scope, userId);
  const [active, setActive] = useState("");
  const [feedback, tell] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const query = useQuery({
    ...publicFreshness,
    queryKey: key,
    queryFn: () => getInquiries({ data: { expectedOwner: userId, scope } }),
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;

  async function change(inquiryId: string, from: InquiryStatus, to: InquiryStatus) {
    if (busy || !inquiryTransitions(scope, from).includes(to)) return;
    if (confirmation !== inquiryId + to) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await updateInquiry({
        data: { expectedOwner: userId, inquiryId, from, to },
      });
      assertSessionOwner(userId, response.ownerId);
    } catch {
      setFailed(true);
    } finally {
      setConfirmation("");
      await client.invalidateQueries({ queryKey: key });
      setBusy(false);
    }
  }

  const waiting =
    data?.inquiries.filter((i) => i.replies?.length && i.replies.at(-1)?.scope !== scope) ?? [];
  async function send(id: string, choice: number) {
    if (busy) return;
    setBusy(true);
    tell("");
    try {
      const result = await sendReply({
        data: { expectedOwner: userId, scope, inquiryId: id, choice, nonce: crypto.randomUUID() },
      });
      assertSessionOwner(userId, result.ownerId);
      tell(result.sent ? "已送出快捷訊息" : "未送出，請確認對話仍有效或稍後再試。");
    } catch {
      tell("無法確認送出結果，請重新整理詢問。");
    } finally {
      await client.invalidateQueries({ queryKey: key });
      setBusy(false);
    }
  }
  const pending =
    data?.inquiries.filter(
      (item) =>
        item.status !== "withdrawn" &&
        item.listing_visible &&
        item.booking?.status === (scope === "agent" ? "requested" : "proposed"),
    ) ?? [];
  const unread =
    scope === "agent" ? (data?.inquiries.filter((item) => item.status === "new") ?? []) : [];
  const title = scope === "consumer" ? "我的物件詢問" : "房仲 CRM 詢問案件";
  return (
    <section aria-label={title} className="av-surface mt-6 min-w-0 space-y-4 p-4 sm:p-6">
      <h2 className="text-xl font-semibold text-primary">{title}</h2>
      <p className="text-sm text-muted-foreground">顯示最近50筆案件。</p>
      <p role="status">{feedback}</p>
      {failed && <p role="alert">狀態更新失敗，請重新確認。</p>}
      {query.isError && <p role="alert">無法取得詢問資料。</p>}
      {!query.isError && !data && <p role="status">正在確認詢問資料…</p>}
      <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
        重新整理詢問
      </Button>
      {data && (waiting.length > 0 || unread.length > 0 || pending.length > 0) && (
        <nav aria-label="待辦案件" className="space-y-2">
          <p className="text-sm text-muted-foreground">
            通知中心 · 最近 50 筆詢問，點選前往第一筆待辦
          </p>
          <div className="flex flex-wrap gap-2">
            {waiting[0] && (
              <a
                className="rounded-xl px-4 py-3 bg-secondary"
                onClick={() => setActive(waiting[0]!.id)}
                href={"#" + scope + "-" + waiting[0].id}
              >
                對方已回覆 {waiting.length} 件
              </a>
            )}
            {unread[0] && (
              <a
                className="rounded-xl px-4 py-3 bg-primary text-primary-foreground"
                href={"#" + scope + "-" + unread[0].id}
              >
                未讀詢問 {unread.length} 件
              </a>
            )}
            {pending[0] && (
              <a
                className="rounded-xl px-4 py-3 bg-secondary"
                href={"#" + scope + "-" + pending[0].id}
              >
                {scope === "agent" ? "看房待回覆" : "改期待確認"} {pending.length} 件
              </a>
            )}
          </div>
        </nav>
      )}
      {data && data.inquiries.length === 0 && <p>目前沒有詢問案件</p>}
      {data && <ViewingCalendar entries={data.inquiries} scope={scope} />}
      {data?.inquiries.map((item) => (
        <article
          id={scope + "-" + item.id}
          key={item.id}
          tabIndex={-1}
          className="av-anchor target:ring-2 target:ring-sky-500 space-y-2 break-words rounded-lg border p-3 text-sm"
        >
          <p className="font-semibold">{statuses[item.status]}</p>
          {item.booking && (
            <ViewingControls
              key={item.id + ":" + item.booking.revision}
              booking={item.booking}
              userId={userId}
              scope={scope}
              id={item.id}
              visible={item.listing_visible}
            />
          )}
          <p className="text-xs text-muted-foreground">物件編號 · {item.listing_id.slice(-8)}</p>
          {item.listing_visible && (
            <Link to="/property/$id" params={{ id: item.listing_id }} className="underline">
              查看物件
            </Link>
          )}
          <p className="whitespace-pre-wrap">{item.message ?? "詢問內容已撤回"}</p>
          <p className="text-muted-foreground">
            <time dateTime={item.created_at}>
              {new Date(item.created_at).toLocaleString("zh-TW", {
                timeZone: "Asia/Taipei",
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </time>
          </p>
          {data?.canChat &&
            item.listing_visible &&
            (item.status === "new" || item.status === "read") &&
            (scope === "consumer" || item.replies.length > 0) && (
              <div className="space-y-2 rounded-xl bg-secondary p-3">
                <Button
                  disabled={busy}
                  aria-expanded={active === item.id}
                  onClick={() => {
                    tell("");
                    setActive(active === item.id ? "" : item.id);
                  }}
                >
                  {active === item.id ? "收合快捷訊息" : "快捷訊息"}
                </Button>
                {active === item.id && (
                  <>
                    <p className="text-xs">
                      僅限本案雙方。會員先傳送即同意房仲回覆。從首則起暫存 30
                      分鐘，服務重啟、撤回或結案即清除。每案 30 則，每人每分鐘 6 則。頁面開啟時約每
                      30 秒更新，預約請另行確認。
                    </p>
                    <ol className="space-y-2">
                      {item.replies.map((r, i) => (
                        <li key={i} className={r.scope === scope ? "text-right" : ""}>
                          <span className="text-xs">
                            {r.scope === scope ? "我" : scope === "agent" ? "會員" : "房仲"} ·{" "}
                            {new Date(r.at).toLocaleTimeString("zh-TW", {
                              timeZone: "Asia/Taipei",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          <p>{phrases[r.scope][r.choice]}</p>
                        </li>
                      ))}
                    </ol>
                    <div className="grid gap-2">
                      {phrases[scope].map((text, i) => (
                        <button
                          key={text}
                          type="button"
                          className="min-h-11 rounded-xl bg-background px-2 disabled:opacity-50"
                          disabled={busy || item.replies.length >= 30}
                          onClick={() => void send(item.id, i)}
                        >
                          傳送「{text}」
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          {inquiryTransitions(scope, item.status).map((to) => (
            <div key={to} className="space-y-1">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={confirmation === item.id + to}
                  disabled={busy}
                  onChange={(event) => setConfirmation(event.target.checked ? item.id + to : "")}
                />
                確認{actions[to]}
                {item.booking && to !== "read" ? "（同步取消有效預約）" : ""}
              </label>
              <Button
                variant="outline"
                disabled={busy || confirmation !== item.id + to}
                onClick={() => void change(item.id, item.status, to)}
              >
                {actions[to]}
              </Button>
            </div>
          ))}
        </article>
      ))}
    </section>
  );
}

// Observe the workspace's private query without issuing another request.
export function NoticeLink({ userId, scope }: { userId: string; scope: InquiryScope }) {
  const q = useQuery({
    ...publicFreshness,
    enabled: false,
    queryKey: privateQueryKey("inquiries-" + scope, userId),
    queryFn: () => getInquiries({ data: { expectedOwner: userId, scope } }),
  });
  const agent = scope === "agent";
  const rows =
    canDisplayPublicData(q) && q.data?.ownerId === userId && q.data.scope === scope
      ? q.data.inquiries
      : null;
  const count = rows?.filter((i) => {
    if (i.status === "withdrawn") return false;
    return (
      (agent && i.status === "new") ||
      (i.listing_visible && i.booking?.status === (agent ? "requested" : "proposed")) ||
      (i.replies?.length && i.replies.at(-1)?.scope !== scope)
    );
  }).length;
  return (
    <a
      className="rounded-xl bg-background p-3 text-sm font-medium"
      href={agent ? "#agent-contacts" : "#account-inquiries"}
    >
      {agent ? "房仲案件" : "我的詢問"}
      <span className="block font-bold text-base">
        {q.isError ? "重新確認" : count === undefined ? "確認中…" : count + " 件提醒"}
      </span>
    </a>
  );
}
