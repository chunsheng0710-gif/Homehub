import { questions, pendingAnswer, type Answers } from "@/lib/listing-disclosure";
export function DisclosureFields({
  value = {},
  change,
}: {
  value?: Answers;
  change: (a: Answers) => void;
}) {
  const done = questions.filter(
    (q) => value[q.key] && value[q.key] !== pendingAnswer && value[q.key] !== "不適用",
  ).length;
  return (
    <details className="rounded-2xl bg-secondary/60 p-3">
      <summary className="cursor-pointer py-3 font-semibold">
        建物與屋況揭露 · {done} / {questions.length}
      </summary>
      <p className="mb-3 text-sm leading-6">
        請按文件及現況填寫，有問題也算已揭露。不確定請選「待確認」，切勿猜測。內容會公開給買方。權狀面積與刊登坪數相同才可選同權狀。請核對建物、土地及他項權利，不要上傳含個資的權狀或謄本。
      </p>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {[...questions]
          .sort(
            (a, b) =>
              Number(["leak", "wall", "extension", "handover"].includes(b.key)) -
              Number(["leak", "wall", "extension", "handover"].includes(a.key)),
          )
          .map((q) => (
            <label key={q.key} className="grid min-w-0 gap-1 text-sm">
              {q.label}
              <select
                aria-label={q.label}
                className="min-h-12 w-full min-w-0 rounded-xl border bg-background px-3 text-base"
                value={value[q.key] ?? ""}
                onChange={(ev) => {
                  const next = { ...value };
                  if (ev.target.value) next[q.key] = ev.target.value;
                  else delete next[q.key];
                  change(next);
                }}
              >
                <option value="">未提供</option>
                <option>{pendingAnswer}</option>
                <option>不適用</option>
                {q.options.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
      </div>
    </details>
  );
}
