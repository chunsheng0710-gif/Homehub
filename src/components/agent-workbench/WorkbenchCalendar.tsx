import { useState } from "react";
import { viewingSlots } from "@/lib/viewing-request";
import { appointmentIcs, appointmentWindow, type Appointment, type CalendarMode } from "./model";
const bookingLabels: Record<string, string> = {
  requested: "待確認",
  proposed: "待改期回覆",
  confirmed: "已確認",
  declined: "已婉拒",
  cancelled: "已取消",
};
const control = "min-h-11 min-w-0 rounded-xl border bg-background px-3 py-2 text-sm";
const panel = "av-surface min-w-0 space-y-4 p-4 sm:p-6";
function downloadCalendar(row: Appointment) {
  const content = appointmentIcs(row);
  if (!content) return;
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "arelvoni-viewing.ics";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function WorkbenchCalendar({ entries, today }: { entries: Appointment[]; today: string }) {
  const [day, setDay] = useState(today);
  const [mode, setMode] = useState<CalendarMode>("week");
  const rows = appointmentWindow(entries, day, mode);
  return (
    <section className={panel} aria-label="看房工作行程">
      <h2 className="text-xl font-semibold">看房行程</h2>
      <p className="text-sm text-muted-foreground">
        台灣時間 · 僅依最近 50 筆站內詢問整理。確認、改期與取消一律回原詢問管理。
      </p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["day", "日"],
            ["week", "週"],
            ["month", "月"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={control + " aria-pressed:bg-primary aria-pressed:text-primary-foreground"}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          基準日期
          <input
            className={control}
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <button className={control} type="button" onClick={() => setDay(today)}>
          今天
        </button>
      </div>
      {!rows.length && <p role="status">這個期間沒有相符的已讀取行程。</p>}
      {rows.map((row) => (
        <article
          key={row.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary p-3 text-sm"
        >
          <div>
            <strong>
              {row.booking?.day} · {viewingSlots[row.booking?.slot ?? -1] ?? "時段未確認"}
            </strong>
            <p>
              {bookingLabels[row.booking?.status ?? ""] ?? "狀態未確認"}
              {!row.listing_visible && " · 物件目前未公開"}
            </p>
            {row.booking?.nextDay && (
              <p>
                改期提議：{row.booking.nextDay} {viewingSlots[row.booking.nextSlot ?? -1] ?? ""}
              </p>
            )}
          </div>
          {appointmentIcs(row) && (
            <button type="button" className={control} onClick={() => downloadCalendar(row)}>
              下載行事曆
            </button>
          )}
        </article>
      ))}
      <a
        className="inline-block min-h-11 content-center font-medium underline"
        href="/account#agent-contacts"
      >
        管理原站內詢問與預約
      </a>
    </section>
  );
}
