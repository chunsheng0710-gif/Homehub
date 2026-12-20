import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";
import { supportCategories, supportCreate, supportLabels, supportResolve } from "@/lib/support";
import { createSupport, readSupport, resolveSupport } from "@/lib/support.functions";

const statusLabels: Record<string, string> = {
  open: "待處理",
  in_review: "處理中",
  resolved: "已結案",
};

export function SupportWorkspace({
  userId,
  founder = false,
}: {
  userId: string;
  founder?: boolean;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <section className="mt-6 space-y-3 rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold">{founder ? "創辦人案件管理" : "客服與申訴"}</h2>
      <p className="text-sm text-muted-foreground">
        營運候選功能，僅供隔離驗收。正式受理管道尚待確認。
      </p>
      <Button variant="outline" onClick={() => setOpened(!opened)}>
        {opened ? "關閉案件" : "開啟案件"}
      </Button>
      {opened && <Cases key={userId} userId={userId} founder={founder} />}
    </section>
  );
}

function Cases({ userId, founder }: { userId: string; founder: boolean }) {
  const [category, setCategory] = useState<(typeof supportCategories)[number]>("support");
  const [listing, setListing] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [reply, setReply] = useState("");
  const [selected, setSelected] = useState("");
  const [next, setNext] = useState<"in_review" | "resolved">("resolved");
  const query = useQuery({
    ...publicFreshness,
    queryKey: privateQueryKey(founder ? "founder-support" : "member-support", userId),
    queryFn: async () => {
      const result = await readSupport({ data: { expectedOwner: userId, founder } });
      assertSessionOwner(userId, result.ownerId);
      return result.tickets;
    },
  });
  const tickets = canDisplayPublicData(query) ? query.data : undefined;
  const create = supportCreate.safeParse({
    expectedOwner: userId,
    category,
    listingId: category === "report" && listing.trim() ? listing.trim() : null,
    message,
  });
  const current = tickets?.find((ticket) => ticket.id === selected);
  const update = supportResolve.safeParse({
    expectedOwner: userId,
    ticketId: selected,
    from: current?.status,
    to: next,
    response: reply,
  });

  async function submit() {
    if (!create.success || founder || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const result = await createSupport({ data: create.data });
      assertSessionOwner(userId, result.ownerId);
      setMessage("");
      setListing("");
      setFeedback("案件已送出。");
      await query.refetch();
    } catch {
      setFeedback("未完成送件，請確認帳號、內容及送件頻率。");
    } finally {
      setBusy(false);
    }
  }

  async function resolve() {
    if (!update.success || !founder || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const result = await resolveSupport({ data: update.data });
      assertSessionOwner(userId, result.ownerId);
      setReply("");
      setSelected("");
      setFeedback("案件已更新。");
      await query.refetch();
    } catch {
      setFeedback("更新失敗，請重新確認權限及案件狀態。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      {!founder && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className="grid gap-1 text-sm">
            案件類型
            <select
              className="min-h-11 rounded border bg-background p-2"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as (typeof supportCategories)[number])
              }
            >
              {supportCategories.map((value) => (
                <option key={value} value={value}>
                  {supportLabels[value]}
                </option>
              ))}
            </select>
          </label>
          {category === "report" && (
            <label className="grid gap-1 text-sm">
              公開物件 UUID（選填）
              <input
                className="min-h-11 rounded border bg-background p-2"
                value={listing}
                onChange={(event) => setListing(event.target.value)}
              />
            </label>
          )}
          <label className="grid gap-1 text-sm">
            案件內容
            <textarea
              className="min-h-24 rounded border bg-background p-2"
              maxLength={1000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            請勿填入身分證、密碼或付款資料。每小時最多3件，每日5件。
          </p>
          <Button type="submit" disabled={busy || !create.success}>
            送出客服案件
          </Button>
        </form>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {query.isError && <p role="alert">無法確認案件資料。</p>}
      {!query.isError && !tickets && <p>正在確認案件權限…</p>}
      {tickets?.length === 0 && <p>目前沒有案件。</p>}
      {tickets?.map((ticket) => (
        <article key={ticket.id} className="space-y-2 break-words rounded-lg border p-3 text-sm">
          <p className="font-semibold">
            {supportLabels[ticket.category as keyof typeof supportLabels]}・
            {statusLabels[ticket.status]}
          </p>
          <p className="break-all">案件編號：{ticket.id}</p>
          <p>{ticket.message}</p>
          {ticket.response && <p>回覆：{ticket.response}</p>}
          {founder && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setSelected(ticket.id);
                setReply("");
                setNext("resolved");
              }}
            >
              處理案件
            </Button>
          )}
        </article>
      ))}
      {founder && current && (
        <form
          className="space-y-3 rounded border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void resolve();
          }}
        >
          <label className="grid gap-1 text-sm">
            處理結果
            <select
              className="min-h-11 rounded border bg-background p-2"
              value={next}
              onChange={(event) => setNext(event.target.value as "in_review" | "resolved")}
            >
              {current.status === "open" && <option value="in_review">處理中</option>}
              <option value="resolved">結案</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            給會員的回覆
            <textarea
              className="min-h-24 rounded border bg-background p-2"
              maxLength={1000}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={!update.success || busy}>
            確認更新案件
          </Button>
        </form>
      )}
    </div>
  );
}
