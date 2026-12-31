import { useRef, useState } from "react";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { initialDraft, parseOwnerDraft, preparationItems, type OwnerDraft } from "./model";
const field = "min-h-11 w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-base";
const button = "min-h-11 rounded-xl border px-4 py-2 font-medium";
export function OwnerPreparation() {
  const [draft, setDraft] = useState<OwnerDraft>(() => ({ ...initialDraft }));
  const [feedback, setFeedback] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  function update<K extends keyof OwnerDraft>(key: K, value: OwnerDraft[K]) {
    generation.current++;
    setDraft((previous) => ({ ...previous, [key]: value }));
    setFeedback("");
  }
  function save() {
    const checked = parseOwnerDraft(draft);
    if (!checked) {
      setFeedback("請核對行政區、坪數及金額格式。不填門牌、姓名、證號或完整地址。");
      return;
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(checked, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "arelvoni-owner-preparation.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeedback("已提供私人草稿下載。檔案由你自行保管，不會上傳。");
  }
  async function restore(file: File | undefined) {
    if (!file) return;
    const version = ++generation.current;
    try {
      if (file.size > 8192) throw new Error("Invalid");
      const checked = parseOwnerDraft(JSON.parse(await file.text()));
      if (version !== generation.current) return;
      if (!checked) throw new Error("Invalid");
      setDraft(checked);
      setFeedback("已在本頁讀取私人草稿，未上傳。");
    } catch {
      if (version === generation.current) setFeedback("無法讀取此檔案，請選擇本工具產生的草稿。");
    } finally {
      if (input.current) input.current.value = "";
    }
  }
  return (
    <main
      className="mx-auto max-w-4xl min-w-0 space-y-6 px-4 py-6"
      aria-label="屋主出售出租準備中心"
    >
      <header className="space-y-3 rounded-3xl bg-[#0B1B32] p-5 text-white sm:p-8">
        <h1 className="text-2xl font-semibold sm:text-3xl">屋主準備中心</h1>
        <p>在聯絡房仲或擬定出售、出租計畫前，先整理房屋資料及待確認事項。</p>
        <p className="text-sm text-white/80">
          這是私人準備工具，不是委託、刊登、房仲配對或交易服務。
        </p>
      </header>
      <section className="av-surface min-w-0 space-y-4 p-4 sm:p-6">
        <h2 className="text-xl font-semibold">私人房屋草稿</h2>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["sale", "準備出售"],
              ["rent", "準備出租"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={draft.mode === mode}
              className={button + " aria-pressed:bg-primary aria-pressed:text-primary-foreground"}
              onClick={() => {
                if (draft.mode !== mode) {
                  generation.current++;
                  setDraft((previous) => ({ ...previous, mode, targetTwd: "" }));
                  setFeedback("");
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          均為選填。僅在此頁記憶體保存；關閉頁面前可自行下載，不會寫入平台資料庫。
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm">
            縣市
            <select
              aria-label="縣市"
              className={field}
              value={draft.city}
              onChange={(e) => {
                const city = e.target.value;
                generation.current++;
                setDraft((previous) => ({ ...previous, city, district: "" }));
                setFeedback("");
              }}
            >
              <option value="">尚未確認</option>
              {ADMINISTRATIVE_CITIES.map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            行政區
            <select
              aria-label="行政區"
              className={field}
              disabled={!draft.city}
              value={draft.district}
              onChange={(e) => update("district", e.target.value)}
            >
              <option value="">尚未確認</option>
              {districtsForCity(draft.city).map((district) => (
                <option key={district}>{district}</option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            房屋類型
            <select
              aria-label="房屋類型"
              className={field}
              value={draft.building}
              onChange={(e) => update("building", e.target.value as OwnerDraft["building"])}
            >
              <option value="">尚未確認</option>
              {["公寓", "電梯大樓", "透天", "套房", "其他"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            面積（坪）
            <input
              className={field}
              inputMode="decimal"
              maxLength={8}
              value={draft.sizePing}
              onChange={(e) => update("sizePing", e.target.value)}
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            期望{draft.mode === "rent" ? "月租" : "售價"}（新台幣元）
            <input
              className={field}
              inputMode="numeric"
              maxLength={12}
              value={draft.targetTwd}
              onChange={(e) => update("targetTwd", e.target.value)}
            />
          </label>
        </div>
      </section>
      <section className="av-surface min-w-0 space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">準備清單</h2>
          <strong>
            {draft.completed.length}／{preparationItems.length}
          </strong>
        </div>
        <progress
          aria-label="準備清單進度"
          className="w-full"
          value={draft.completed.length}
          max={preparationItems.length}
        />
        {preparationItems.map((item) => (
          <label key={item.id} className="flex min-h-11 items-start gap-3 rounded-xl border p-3">
            <input
              className="mt-1 size-4 shrink-0"
              type="checkbox"
              checked={draft.completed.includes(item.id)}
              onChange={(e) =>
                update(
                  "completed",
                  e.target.checked
                    ? [...draft.completed, item.id]
                    : draft.completed.filter((id) => id !== item.id),
                )
              }
            />
            <span>{item.text}</span>
          </label>
        ))}
        <p className="text-sm text-muted-foreground">
          勾選不代表資格、法律、契約或房屋資訊已由平台核驗。
        </p>
      </section>
      <section className="av-surface space-y-3 p-4 sm:p-6">
        <h2 className="text-xl font-semibold">行情與下一步</h2>
        <p>查看公開資訊，準備好問題後自行選擇適合的合格專業人士。平台不代收委託或安排媒合。</p>
        <div className="flex flex-wrap gap-3">
          <a
            href="https://lvr.land.moi.gov.tw/"
            className={button}
            target="_blank"
            rel="noreferrer"
          >
            內政部實價登錄
          </a>
          <a href={draft.mode === "sale" ? "/buy" : "/rent"} className={button}>
            查看站內公開房源
          </a>
        </div>
      </section>
      <section className="av-surface min-w-0 space-y-3 p-4 sm:p-6">
        <h2 className="text-xl font-semibold">查看房仲公開名片</h2>
        <KnownCardLookup />
        <p className="text-sm text-muted-foreground">
          僅可查詢已知名片代碼，不顯示未授權或資格失效的資料；公開名片由既有查核機制提供。
        </p>
      </section>
      <section className="av-surface min-w-0 space-y-3 p-4 sm:p-6">
        <h2 className="text-xl font-semibold">私人保存及撤回</h2>
        <div className="flex flex-wrap gap-2">
          <button className={button} type="button" onClick={save}>
            下載草稿
          </button>
          <button className={button} type="button" onClick={() => input.current?.click()}>
            載入本機草稿
          </button>
          <input
            ref={input}
            aria-label="載入本機草稿檔案"
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => void restore(e.target.files?.[0])}
          />
          <button
            className={button}
            type="button"
            onClick={() => {
              if (!window.confirm("清除目前在本頁的私人草稿？已下載檔案須自行刪除。")) return;
              generation.current++;
              setDraft({ ...initialDraft });
              setFeedback("已清除本頁草稿；已下載的檔案不受影響。");
            }}
          >
            撤回本頁草稿
          </button>
        </div>
        <p role="status">{feedback}</p>
      </section>
    </main>
  );
}

function KnownCardLookup() {
  const [code, setCode] = useState("");
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code.trim());
  return (
    <div className="space-y-2">
      <label className="grid min-w-0 gap-1 text-sm">
        名片代碼
        <input
          className={field}
          value={code}
          maxLength={36}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
        />
      </label>
      {valid ? (
        <a
          className={button + " inline-block"}
          href={"/agent?card=" + encodeURIComponent(code.trim())}
        >
          查看公開名片
        </a>
      ) : (
        <p className="text-sm">輸入房仲提供的 36 字元名片代碼。</p>
      )}
    </div>
  );
}
