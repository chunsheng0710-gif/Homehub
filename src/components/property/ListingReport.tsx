import { coreLabels } from "@/lib/listing-disclosure";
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
  const follow = [...new Set([...r.flags, ...r.missing])];
  const main = coreLabels.map((l) => r.rows.find((x) => x.label === l)!);
  const history = [
    "建商",
    "完工年份",
    "建造執照",
    "使用執照",
    "建築構造",
    "樓層與總樓層",
    "耐震評估",
    "消防檢查",
    "歷史修繕",
    "檢測紀錄",
  ];
  function row(x: (typeof r.rows)[number]) {
    return (
      <div className="min-w-0 border-b py-3 text-sm" key={x.label}>
        <dt className="flex justify-between gap-2 text-muted-foreground">
          {x.label}
          {x.value !== x.state && <span>{x.state}</span>}
        </dt>
        <dd className="break-words font-semibold">
          {x.value}
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            {x.evidence
              ? ["刊登者註記", x.evidence.source, x.evidence.date || "日期未提供", x.evidence.note]
                  .filter(Boolean)
                  .join(" · ")
              : x.answered
                ? "刊登者填寫 · 來源與日期未標示"
                : ""}
          </span>
        </dd>
      </div>
    );
  }
  const questions = follow.map((x) => x.ask);
  const remaining = questions.filter((q) => !checked.includes(q));
  const text = remaining.map((s, i) => i + 1 + ". " + s).join("\n");
  return (
    <section
      id="disclosure"
      aria-label="補充資訊完整度"
      className="scroll-mt-24 overflow-hidden rounded-3xl bg-card shadow-sm ring-1 ring-foreground/10"
    >
      <div className="bg-[#0b1b32] p-4 text-white sm:p-6">
        <h2 className="text-lg font-semibold">看房重點｜屋況、費用與產權</h2>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {main.map((x) => (
            <div key={x.label} className="min-w-0 break-words rounded-xl bg-white/10 p-3">
              <dt className="text-xs text-[#87cefa]">{x.label}</dt>
              <dd className={r.flags.includes(x) ? "font-bold text-amber-200" : "font-semibold"}>
                {x.value}
                {x.state === "待確認" && x.value !== x.state && " · 待確認"}
              </dd>
              {x.evidence || x.answered ? (
                <dd className="mt-1 text-xs leading-5 text-slate-200">
                  {x.evidence?.source ?? "刊登者填寫"} · {x.evidence?.date || "日期未提供"}
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs leading-5 text-white/80">
          完整度只看資訊揭露，不評分屋況或安全。未提供或未發現仍需查證。來源及日期由刊登者標示，非平台代為調閱。
          <br />
          請房仲提供正式不動產說明書，並核對最新謄本。本站資訊與清單僅供比較，不代替正式說明、簽署或專業查驗。
        </p>
      </div>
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
            以適用的 {r.total}{" "}
            項補充資料等權計算，四捨五入。不適用排除於分母，未填及待確認均不計分，揭露問題也算完整。照片與基本必填欄位另列。此比例不代表屋況評分或官方認證。
          </p>
          <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
            {r.rows.filter((x) => !history.includes(x.label)).map(row)}
          </dl>
        </div>
      </details>
      <details className="border-b px-4 sm:px-6">
        <summary className="cursor-pointer py-4 font-semibold">建築履歷與官方查詢</summary>
        <dl className="grid gap-x-8 sm:grid-cols-2">
          {r.rows.filter((x) => history.includes(x.label)).map(row)}
        </dl>
        <div className="space-y-3 py-4 text-sm">
          <p>土地使用分區說明土地可怎麼用，建物用途則看建物登記及使用執照。請核對最新文件。</p>
          <p>
            高氯離子混凝土、輻射污染與建築安全均待確認。查無紀錄不代表沒有風險。以下另開官方網站，不傳送物件地址。
          </p>
          <div className="grid sm:grid-cols-2">
            {[
              ["全國土地使用分區", "https://ngis.nlma.gov.tw/TCDNewHomeA.aspx"],
              ["全國建築管理資訊系統 · 公安申報", "https://cloudbm.nlma.gov.tw/CPTL/"],
              [
                "核安會 · 輻射屋查詢",
                "https://www.nusc.gov.tw/輻射防護/查詢服務/輻射屋查詢--4_32_2620.html",
              ],
              ["臺北市海砂屋列管清冊（限臺北市）", "https://data.gov.tw/dataset/128196"],
            ].map(([label, url]) => (
              <a href={url} target="_blank" rel="noreferrer" key={url} className="py-3 underline">
                {label} ↗
              </a>
            ))}
          </div>
        </div>
      </details>
      <div className="space-y-3 p-4 sm:p-6">
        <aside className="rounded-xl bg-secondary p-4 text-sm leading-6">
          <strong>請房仲說明並提供不動產說明書</strong>
          <p>這份清單僅協助看房，不能取代法定說明書、專業查證、契約或簽署。</p>
        </aside>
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
