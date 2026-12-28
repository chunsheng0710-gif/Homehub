import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Booking, InquiryScope, ViewingAction } from "@/lib/inquiries";
import { changeViewing } from "@/lib/inquiries.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { viewingSlots, taiwanDate, viewingRequestMessage } from "@/lib/viewing-request";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
const labels = {
  requested: "等待房仲確認",
  proposed: "等待會員回覆",
  confirmed: "已確認看房",
  declined: "房仲已婉拒",
  cancelled: "已取消看房",
};
const buttons = {
  confirm: "確認看房",
  propose: "提議改期",
  accept: "接受改期",
  reject: "拒絕改期",
  cancel: "取消看房",
  decline: "婉拒看房",
};
export function ViewingCalendar({
  entries,
  scope,
}: {
  entries: { id: string; booking?: Booking | undefined }[];
  scope: InquiryScope;
}) {
  const [selected, setSelected] = useState("");
  const [month, setMonth] = useState(() => taiwanDate(new Date()).slice(0, 7));
  const [only, setOnly] = useState(false);
  const bookings = entries
    .flatMap((e) => (e.booking ? [{ id: e.id, ...e.booking }] : []))
    .sort((a, b) => a.day.localeCompare(b.day) || a.slot - b.slot);
  if (!bookings.length) return null;
  const matching = bookings.filter((b) => !only || b.status === "confirmed");
  const shown = matching.filter((b) => !selected || b.day === selected);
  const first = new Date(month + "-01T00:00:00Z");
  const shift = (delta: number) =>
    new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + delta, 1))
      .toISOString()
      .slice(0, 7);
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const today = taiwanDate(new Date());
  return (
    <section
      aria-label="看房行事曆"
      className="space-y-3 rounded-2xl bg-primary p-4 text-primary-foreground"
    >
      <h3 className="text-lg font-semibold">看房行事曆</h3>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
        只看已確認
      </label>
      <details className="rounded-xl bg-white/10 p-2">
        <summary className="cursor-pointer p-2">按日期查看</summary>
        <div className="flex items-center justify-between">
          {([-1, 0, 1] as const).map((offset) => (
            <button
              type="button"
              key={offset}
              className="min-h-11 px-2 text-sm"
              aria-label={offset === 0 ? "回到本月" : offset < 0 ? "上個月" : "下個月"}
              onClick={() => {
                setMonth(offset === 0 ? today.slice(0, 7) : shift(offset));
                setSelected("");
              }}
            >
              {offset === 0 ? month : offset < 0 ? "‹" : "›"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-7 text-center text-sm">
          {Array.from("日一二三四五六").map((w) => (
            <span key={w}>{w}</span>
          ))}
          {Array.from({ length: first.getUTCDay() }, (_, i) => (
            <span aria-hidden="true" key={"blank" + i} />
          ))}
          {Array.from({ length: last }, (_, i) => {
            const date = month + "-" + String(i + 1).padStart(2, "0");
            const count = matching.filter((b) => b.day === date).length;
            return (
              <button
                type="button"
                key={date}
                disabled={!count}
                aria-current={date === today ? "date" : undefined}
                aria-pressed={selected === date}
                aria-label={date + "，" + count + " 筆"}
                className="min-h-10 rounded-lg font-semibold text-sky disabled:font-normal disabled:text-white/60 aria-pressed:bg-white aria-pressed:text-primary aria-current:underline"
                onClick={() => setSelected(selected === date ? "" : date)}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </details>
      {selected && (
        <button type="button" className="min-h-11 underline" onClick={() => setSelected("")}>
          清除日期篩選 · {selected}
        </button>
      )}
      {!shown.length && <p>{selected ? "這一天沒有符合的看房。" : "目前沒有已確認的看房。"}</p>}
      {shown.map((b) => (
        <a
          href={"#" + scope + "-" + b.id}
          key={b.id}
          className="block rounded-xl bg-white/10 p-3 text-sm"
        >
          <time dateTime={b.day}>
            {b.day} · {viewingSlots[b.slot]}
          </time>
          <span className="block font-semibold">
            {labels[b.status]}
            {b.nextDay ? " · 有改期提議" : ""}
          </span>
        </a>
      ))}
      <p className="text-xs">台灣時間 · 依最近 50 筆詢問整理</p>
    </section>
  );
}
export function ViewingControls({
  booking: b,
  userId,
  scope,
  id,
  visible,
}: {
  booking: Booking;
  userId: string;
  scope: InquiryScope;
  id: string;
  visible: boolean;
}) {
  const [action, setAction] = useState<ViewingAction | null>(null);
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState(0);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const now = new Date();
  const actions: ViewingAction[] = [];
  if (["requested", "confirmed", "proposed"].includes(b.status)) {
    if (visible && scope === "agent") {
      if (b.status === "requested") actions.push("confirm");
      actions.push("propose");
      if (b.status !== "confirmed") actions.push("decline");
    }
    if (visible && scope === "consumer" && b.nextDay) actions.push("accept", "reject");
    actions.push("cancel");
  }
  const valid =
    action !== "propose" ||
    Boolean(
      viewingRequestMessage(day, viewingSlots[slot] ?? "", now) &&
      (day !== b.day || slot !== b.slot),
    );
  async function save() {
    if (!action || busy || !valid || !actions.includes(action)) return;
    setBusy(true);
    try {
      const result = await changeViewing({
        data: {
          expectedOwner: userId,
          inquiryId: id,
          revision: b.revision,
          action,
          ...(action === "propose" ? { proposal: { day, slot } } : {}),
        },
      });
      assertSessionOwner(userId, result.ownerId);
      toast.success("已更新看房行程");
    } catch {
      toast.error("未能更新，請確認時段衝突或最新狀態。");
    } finally {
      setBusy(false);
      setAction(null);
      await client.invalidateQueries({ queryKey: privateQueryKey("inquiries-" + scope, userId) });
    }
  }
  return (
    <div className="space-y-3 rounded-xl bg-secondary p-3">
      <p className="font-semibold">
        {labels[b.status]} · {b.day} {viewingSlots[b.slot]}
      </p>
      {b.nextDay && b.nextSlot !== null && (
        <p>
          提議時段：{b.nextDay} {viewingSlots[b.nextSlot]}，待會員同意。
          {b.status === "confirmed" && "確認前保留原時段。"}
        </p>
      )}
      {!action ? (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Button key={a} variant="outline" onClick={() => setAction(a)}>
              {buttons[a]}
            </Button>
          ))}
        </div>
      ) : (
        <>
          {action === "propose" && (
            <div className="grid gap-2">
              <label>
                改期日期
                <input
                  type="date"
                  className="block min-h-11 w-full min-w-0 rounded-lg bg-background p-2"
                  min={taiwanDate(now)}
                  max={taiwanDate(new Date(now.getTime() + 30 * 86400000))}
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
              <label>
                改期時段
                <select
                  className="block min-h-11 w-full rounded-lg bg-background p-2"
                  value={slot}
                  onChange={(e) => setSlot(Number(e.target.value))}
                >
                  {viewingSlots.map((v, i) => (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {!valid && <p>請選擇不同且尚未開始的時段。</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button disabled={!valid || busy} onClick={() => void save()}>
              確定{buttons[action]}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setAction(null)}>
              返回
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
