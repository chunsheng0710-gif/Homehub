import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import { formatPrice } from "@/lib/format";
import type { SearchParams } from "@/lib/search-params";
import type { TransactionType } from "@/types/listing";

const PRICE_STEPS: Record<TransactionType, number[]> = {
  sale: [5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000, 30_000_000, 40_000_000],
  rent: [10_000, 15_000, 20_000, 25_000, 30_000, 40_000],
};
const AREA_STEPS = [10, 20, 30, 40, 50, 60, 80];
const BEDS = [1, 2, 3, 4];

const selectCls =
  "h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base text-foreground";

function NumSelect({
  id,
  label,
  value,
  steps,
  fmt,
  onChange,
}: {
  id: string;
  label: string;
  value: number | undefined;
  steps: number[];
  fmt: (n: number) => string;
  onChange: (v: number | undefined) => void;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
        className={selectCls}
      >
        <option value="">{label.includes("最低") ? "不限（最低）" : "不限（最高）"}</option>
        {steps.map((n) => (
          <option key={n} value={n}>
            {fmt(n)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function FilterPanel({
  search,
  mode,
  onChange,
}: {
  search: SearchParams;
  mode: TransactionType;
  onChange: (patch: Partial<SearchParams>) => void;
}) {
  const priceLabel = mode === "sale" ? "總價" : "月租金";
  const groupTitle = "mb-2 text-sm font-semibold text-primary";
  return (
    <div className="space-y-6">
      <div>
        <label htmlFor="f-q" className={groupTitle + " block"}>
          關鍵字
        </label>
        <input
          id="f-q"
          value={search.q ?? ""}
          onChange={(e) => onChange({ q: e.target.value || undefined })}
          placeholder="路名、社區或關鍵字"
          className={selectCls + " placeholder:text-muted-foreground"}
        />
      </div>
      <div>
        <label className={groupTitle + " block"}>
          縣市
          <select
            className={selectCls}
            value={search.city ?? ""}
            onChange={(e) => onChange({ city: e.target.value || undefined, district: undefined })}
          >
            <option value="">全部縣市</option>
            {[
              "台北市",
              "新北市",
              "基隆市",
              "桃園市",
              "新竹市",
              "新竹縣",
              "苗栗縣",
              "台中市",
              "彰化縣",
              "南投縣",
              "雲林縣",
              "嘉義市",
              "嘉義縣",
              "台南市",
              "高雄市",
              "屏東縣",
              "宜蘭縣",
              "花蓮縣",
              "台東縣",
              "澎湖縣",
              "金門縣",
              "連江縣",
            ].map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <label className={groupTitle + " block"}>
          行政區
          <input
            className={selectCls}
            value={search.district ?? ""}
            maxLength={50}
            placeholder="例如西屯區"
            onChange={(e) => onChange({ district: e.target.value || undefined })}
          />
        </label>
      </div>
      <fieldset>
        <legend className={groupTitle}>{priceLabel}</legend>
        <div className="grid grid-cols-2 gap-2">
          <NumSelect
            id="f-minPrice"
            label={`最低${priceLabel}`}
            value={search.minPrice}
            steps={PRICE_STEPS[mode]}
            fmt={(n) => formatPrice(n, mode)}
            onChange={(v) => onChange({ minPrice: v })}
          />
          <NumSelect
            id="f-maxPrice"
            label={`最高${priceLabel}`}
            value={search.maxPrice}
            steps={PRICE_STEPS[mode]}
            fmt={(n) => formatPrice(n, mode)}
            onChange={(v) => onChange({ maxPrice: v })}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend className={groupTitle}>坪數</legend>
        <div className="grid grid-cols-2 gap-2">
          <NumSelect
            id="f-minArea"
            label="最低坪數"
            value={search.minArea}
            steps={AREA_STEPS}
            fmt={(n) => `${n} 坪`}
            onChange={(v) => onChange({ minArea: v })}
          />
          <NumSelect
            id="f-maxArea"
            label="最高坪數"
            value={search.maxArea}
            steps={AREA_STEPS}
            fmt={(n) => `${n} 坪`}
            onChange={(v) => onChange({ maxArea: v })}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend className={groupTitle}>房數</legend>
        <div className="grid grid-cols-5 gap-2">
          {[undefined, ...BEDS].map((b) => {
            const on = search.beds === b;
            return (
              <button
                key={b ?? "any"}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ beds: b })}
                className={`h-11 rounded-xl border text-sm font-medium ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-primary"}`}
              >
                {b === undefined ? "不限" : `${b}房+`}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div>
        <label htmlFor="f-type" className={groupTitle + " block"}>
          建物類型
        </label>
        <select
          id="f-type"
          value={search.type ?? ""}
          onChange={(e) => onChange({ type: e.target.value || undefined })}
          className={selectCls}
        >
          <option value="">全部類型</option>
          {Object.entries(PROPERTY_TYPE_NAMES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
