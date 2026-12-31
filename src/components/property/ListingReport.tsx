import { useState } from "react";
import { ChevronDown, ClipboardList, Copy } from "lucide-react";
import { report, type Facts } from "@/lib/listing-completeness";

function Ring({ value, small = false }: { value: number; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={
        "relative grid shrink-0 place-items-center font-semibold tabular-nums " +
        (small ? "size-12 text-xs" : "size-[76px] text-lg")
      }
    >
      <svg
        viewBox="0 0 44 44"
        className="absolute inset-0 size-full -rotate-90 fill-none"
        strokeWidth="3"
      >
        <circle cx="22" cy="22" r="19" stroke="currentColor" opacity=".14" />
        {value > 0 && (
          <circle
            cx="22"
            cy="22"
            r="19"
            pathLength="100"
            strokeDasharray={value + " 100"}
            strokeLinecap="round"
            className={small ? "stroke-sky-600 dark:stroke-sky-300" : "stroke-[#87CEFA]"}
          />
        )}
      </svg>
      {value}%
    </span>
  );
}
export function ReportBadge({ facts }: { facts: Facts }) {
  const r = report(facts);
  return (
    <div
      role="group"
      aria-label={"補充資訊完整度 " + r.percent + "%"}
      className="flex items-center gap-3 rounded-2xl bg-[#f4f6f8] px-3 py-2 text-[#153654] dark:bg-[#153654] dark:text-white"
    >
      <Ring value={r.percent} small />
      <div className="min-w-0 text-xs leading-5">
        <div className="font-semibold">
          補充資訊 {r.done}／{r.total} 項
        </div>
        <div>
          {r.flags.length
            ? "留意 · " +
              r.flags.map((x) => (x.value === "有紀錄" ? "曾有漏水紀錄" : x.value)).join("、")
            : r.missing.length
              ? r.missing
                  .slice(0, 2)
                  .map((x) => x.label)
                  .join("、") + "待確認"
              : "各項已填，請現場核對"}
        </div>
      </div>
    </div>
  );
}
export function ListingReport({ facts }: { facts: Facts }) {
  const r = report(facts);
  const [copied, feedback] = useState("");
  const [checked, mark] = useState<string[]>([]);
  const follow = [...r.flags, ...r.missing];
  const questions = follow.map((x) => x.ask);
  const remaining = questions.filter((q) => !checked.includes(q));
  const text = remaining.map((s, i) => i + 1 + ". " + s).join("\n");
  return (
    <section
      id="disclosure"
      aria-label="補充資訊完整度"
      className="scroll-mt-24 overflow-hidden rounded-3xl bg-card shadow-sm ring-1 ring-foreground/10"
    >
      <details>
        <summary className="group flex cursor-pointer list-none items-center gap-3 bg-gradient-to-br from-[#153654] to-[#0B1B32] p-4 text-white sm:gap-5 sm:p-6 [&::-webkit-details-marker]:hidden">
          <Ring value={r.percent} />
          <span className="flex-1 text-sm">
            <span className="block font-semibold text-[#87CEFA]">補充資訊完整度</span>
            <span className="mt-1 block text-lg font-bold">
              已提供 {r.done}／{r.total} 項
            </span>
            <span className="text-xs text-white/80">查看各項揭露與計算方式</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-5 shrink-0 motion-safe:transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="p-4 sm:p-6">
          <p className="text-sm leading-6 text-muted-foreground">
            以刊登者填寫的 {r.total}{" "}
            項補充資料等權計算，四捨五入。未填及待確認均不計分，揭露問題也算完整。照片與基本必填欄位另列。此比例不代表屋況評分或官方認證。
          </p>
          <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
            {r.rows.map((x) => (
              <div key={x.label} className="flex justify-between gap-3 border-b py-3 text-sm">
                <dt className="shrink-0">{x.label}</dt>
                <dd
                  className={"text-right " + (x.answered ? "font-medium" : "text-muted-foreground")}
                >
                  {x.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
      <div className="space-y-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <ClipboardList className="size-5" aria-hidden="true" />
            看房前先問
          </h2>
          {remaining.length > 0 && (
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-secondary px-4 text-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text);
                  feedback("已複製問題");
                } catch {
                  feedback("請長按下方文字複製");
                }
              }}
            >
              <Copy className="size-4" />
              複製問題
            </button>
          )}
        </div>
        {!!r.flags.length && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-950 dark:bg-amber-950 dark:text-amber-100">
            刊登者揭露 · {r.flags.map((x) => x.label + "：" + x.value).join("、")}
          </p>
        )}
        {r.missing.length > 0 ? (
          <p className="text-sm leading-6">
            {r.missing
              .slice(0, 3)
              .map((x) => x.label)
              .join("、")}
            {r.missing.length > 3 ? "等 " + r.missing.length + " 項" : ""}待確認
          </p>
        ) : (
          <p className="text-sm">各項均已提供，建議看房時核對現況與文件。</p>
        )}
        <p role="status" className="empty:hidden text-sm">
          {copied}
        </p>
        {copied.startsWith("請") && (
          <textarea
            aria-label="待詢問清單"
            className="w-full rounded-xl border bg-background p-3"
            rows={5}
            value={text}
            readOnly
          />
        )}
        {!!questions.length && (
          <details>
            <summary className="cursor-pointer py-3 text-sm font-semibold">
              看房核對清單 · 剩 {remaining.length} 題
            </summary>
            <p className="text-xs text-muted-foreground">
              勾選僅供本頁記錄，不改變物件資料。複製時只包含未勾選的問題。
            </p>
            {questions.map((q) => (
              <label key={q} className="flex min-h-12 items-center gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={checked.includes(q)}
                  onChange={(ev) => {
                    feedback("");
                    mark(ev.target.checked ? [...checked, q] : checked.filter((k) => k !== q));
                  }}
                />
                {q}
              </label>
            ))}
          </details>
        )}
      </div>
    </section>
  );
}
