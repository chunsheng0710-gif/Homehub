import { useState } from "react";
import {
  evidenceLabels,
  notes,
  sourceLabels,
  validEvidence,
  type Evidence,
} from "@/lib/listing-disclosure";
import { validExtras, type Extras } from "@/lib/listing-area";
const field = "mt-1 block min-h-11 w-full min-w-0 rounded-xl border bg-background p-2 text-base";
export function SourceFields({ value, change }: { value: Extras; change: (v: Extras) => void }) {
  const [label, pick] = useState("漏水紀錄");
  const item = value.evidence?.[label];
  function update(patch: Partial<Evidence>) {
    const evidence = { ...value.evidence };
    const next = { source: "", date: "", note: "", ...item, ...patch };
    if (next.source) evidence[label] = next;
    else delete evidence[label];
    change({ ...value, evidence });
  }
  return (
    <details className="rounded-2xl bg-secondary/50 p-3 text-sm">
      <summary className="cursor-pointer py-3 font-semibold">建築履歷與資料來源（選填）</summary>
      <p>
        只填已獲授權公開的摘要。請勿輸入私人姓名、聯絡方式、門牌或敏感文件。建商限公司全名，無法確認可留白。
      </p>
      <div className="my-3 grid min-w-0 gap-3 sm:grid-cols-2">
        <label>
          建商
          <input
            className={field}
            maxLength={40}
            value={value.builder ?? ""}
            onChange={(e) => change({ ...value, builder: e.target.value })}
          />
        </label>
        <label>
          完工年份（西元）
          <input
            className={field}
            maxLength={4}
            inputMode="numeric"
            value={value.built ?? ""}
            onChange={(e) => change({ ...value, built: e.target.value })}
          />
        </label>
      </div>
      {!validExtras({
        ...value,
        answers: {},
        tags: [],
        aspect: "",
        fee: "",
        stops: [],
        evidence: {},
      }) && <p role="alert">請填西元四位年份及以公司、建設或營造結尾的建商名稱，或留白。</p>}
      <p>逐項選擇資料依據。保留原始文件，僅在有權提供時私下出示遮蔽個資的版本。</p>
      <div className="grid min-w-0 gap-3 py-3 sm:grid-cols-2">
        <label>
          說明項目
          <select
            aria-label="說明項目"
            className={field}
            value={label}
            onChange={(e) => pick(e.target.value)}
          >
            {evidenceLabels.map((l) => (
              <option key={l} value={l}>
                {l}
                {value.evidence?.[l] ? " · 已註記" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          資料來源
          <select
            className={field}
            aria-label="資料來源"
            value={item?.source ?? ""}
            onChange={(e) => update({ source: e.target.value })}
          >
            <option value="">未標示</option>
            {sourceLabels.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {item && (
          <>
            <label className="min-w-0">
              資料日期
              <input
                type="date"
                className={field}
                value={item.date}
                onChange={(e) => update({ date: e.target.value })}
              />
            </label>
            <label>
              查證說明
              <select
                className={field}
                value={item.note}
                onChange={(e) => update({ note: e.target.value })}
              >
                <option value="">不加註</option>
                {notes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      {Object.entries(value.evidence ?? {}).map(([k, v]) => (
        <button
          className="block min-h-11 text-left underline"
          type="button"
          key={k}
          onClick={() => pick(k)}
        >
          {k} · {v.source} {v.date} {validEvidence(k, v) ? "" : "請更正資料日期"}
        </button>
      ))}
    </details>
  );
}
