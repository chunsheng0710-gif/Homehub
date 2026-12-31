import { SourceFields } from "./SourceFields";
import { DisclosureFields } from "./DisclosureFields";
import { amenities, aspects, features, type Extras } from "@/lib/listing-area";
const field = "block mt-1 w-full min-w-0 rounded-lg border bg-background px-2 py-3 text-base";
export function ListingExtras({
  value: e,
  change,
}: {
  value: Extras;
  change: (e: Extras) => void;
}) {
  return (
    <div className="sm:col-span-2 min-w-0 space-y-4">
      <DisclosureFields value={e.answers ?? {}} change={(answers) => change({ ...e, answers })} />
      <SourceFields value={e} change={change} />
      <details>
        <summary className="cursor-pointer py-3 font-semibold">設備、管理費與採光（選填）</summary>
        <div className="flex flex-wrap gap-2">
          {features.map((tag) => (
            <label
              key={tag}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-secondary px-3 text-sm"
            >
              <input
                type="checkbox"
                checked={e.tags.includes(tag)}
                onChange={(ev) =>
                  change({
                    ...e,
                    tags: ev.target.checked ? [...e.tags, tag] : e.tags.filter((t) => t !== tag),
                  })
                }
              />
              {tag}
            </label>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-3 text-sm">
          <label>
            管理費（元/月）
            <input
              className={field}
              inputMode="numeric"
              maxLength={6}
              pattern="[0-9]*"
              value={e.fee}
              onChange={(ev) => change({ ...e, fee: ev.target.value })}
            />
          </label>
          <label>
            主要採光面
            <select
              className={field}
              value={e.aspect}
              onChange={(ev) => change({ ...e, aspect: ev.target.value })}
            >
              <option value="">未提供</option>
              {aspects.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
        </div>
      </details>
      <p className="text-sm text-muted-foreground">
        可填 8 處公開地標。請填自行核實且可公開的路線距離，未知留白。勿填門牌、座標或聯絡資訊。
      </p>
      {e.stops.map((s, i) => {
        const update = (k: keyof typeof s, v: string) =>
          change({ ...e, stops: e.stops.map((item, j) => (i === j ? { ...item, [k]: v } : item)) });
        return (
          <div
            key={i}
            className="grid min-w-0 grid-cols-2 gap-2 rounded-2xl bg-secondary p-3 text-sm"
          >
            <label>
              機能類別
              <select
                className={field}
                value={s.kind}
                onChange={(ev) => update("kind", ev.target.value)}
              >
                {amenities.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => change({ ...e, stops: e.stops.filter((_, j) => i !== j) })}
            >
              移除第 {i + 1} 處
            </button>
            <label className="col-span-2">
              地標名稱
              <input
                className={field}
                value={s.name}
                maxLength={40}
                onChange={(ev) => update("name", ev.target.value)}
              />
            </label>
            {(["walk", "drive"] as const).map((k) => (
              <label key={k}>
                {k === "walk" ? "步行" : "開車"}（公尺）
                <input
                  inputMode="numeric"
                  maxLength={6}
                  className={field}
                  value={s[k]}
                  onChange={(ev) => update(k, ev.target.value)}
                />
              </label>
            ))}
          </div>
        );
      })}
      {e.stops.length < 8 && (
        <button
          type="button"
          className="min-h-12 w-full rounded-xl border border-dashed border-sky-500 text-sm font-semibold"
          onClick={() =>
            change({ ...e, stops: [...e.stops, { kind: "超商", name: "", walk: "", drive: "" }] })
          }
        >
          ＋ 新增附近機能
        </button>
      )}
    </div>
  );
}
