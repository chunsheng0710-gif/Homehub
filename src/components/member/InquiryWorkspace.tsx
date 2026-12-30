import { ViewingControls, ViewingCalendar } from "./ViewingCalendar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { inquiryTransitions, type InquiryScope, type InquiryStatus } from "@/lib/inquiries";
import { getInquiries, updateInquiry } from "@/lib/inquiries.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

const statuses = { new: "新詢問", read: "已讀", closed: "已結案", withdrawn: "已撤回" } as const;
const actions = { new: "新詢問", read: "標為已讀", closed: "結案", withdrawn: "撤回詢問" };

export function InquiryWorkspace({ userId, scope }: { userId: string; scope: InquiryScope }) {
  const client = useQueryClient();
  const key = privateQueryKey("inquiries-" + scope, userId);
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
      {failed && <p role="alert">狀態更新失敗，請重新確認。</p>}
      {query.isError && <p role="alert">無法取得詢問資料。</p>}
      {!query.isError && !data && <p role="status">正在確認詢問資料…</p>}
      <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
        重新整理詢問
      </Button>
      {data && (unread.length > 0 || pending.length > 0) && (
        <nav aria-label="待辦案件" className="space-y-2">
          <p className="text-sm text-muted-foreground">最近 50 筆詢問 · 點選前往第一筆待辦</p>
          <div className="flex flex-wrap gap-2">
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
