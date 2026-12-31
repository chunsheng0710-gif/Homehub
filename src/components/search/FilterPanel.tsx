import { useId } from "react";
import { DISTRICTS, PROPERTY_TYPE_NAMES } from "@/data/districts";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { normalizeDistrict } from "@/lib/location";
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
        {[...new Set(value === undefined ? steps : [...steps, value])]
          .sort((a, b) => a - b)
          .map((n) => (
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
  const prefix = useId();
  const priceLabel = mode === "sale" ? "總價" : "月租金";
  const groupTitle = "mb-2 text-sm font-semibold text-primary";
  const legacy = DISTRICTS.find((entry) => entry.id === search.district);
  const city = search.city ?? (legacy ? "台中市" : "");
  return (
    <div className="space-y-6">
      <div>
        <label htmlFor={prefix + "-f-q"} className={groupTitle + " block"}>
          關鍵字
        </label>
        <input
          id={prefix + "-f-q"}
          value={search.q ?? ""}
          onChange={(e) => onChange({ q: e.target.value || undefined })}
          maxLength={50}
          placeholder="物件編號或標題關鍵字"
          className={selectCls + " placeholder:text-muted-foreground"}
        />
      </div>
      <div>
        <label className={groupTitle + " block"}>
          縣市
          <select
            className={selectCls}
            value={city}
            onChange={(e) => onChange({ city: e.target.value || undefined, district: undefined })}
          >
            <option value="">全部縣市</option>
            {ADMINISTRATIVE_CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <label className={groupTitle + " block"}>
          行政區
          <select
            className={selectCls}
            disabled={!city}
            value={legacy?.name ?? normalizeDistrict(search.district ?? "")}
            onChange={(e) => onChange({ city, district: e.target.value || undefined })}
          >
            <option value="">全部行政區</option>
            {districtsForCity(city).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend className={groupTitle}>{priceLabel}</legend>
        <div className="grid grid-cols-2 gap-2">
          <NumSelect
            id={prefix + "-f-minPrice"}
            label={`最低${priceLabel}`}
            value={search.minPrice}
            steps={PRICE_STEPS[mode]}
            fmt={(n) => formatPrice(n, mode)}
            onChange={(v) => onChange({ minPrice: v })}
          />
          <NumSelect
            id={prefix + "-f-maxPrice"}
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
            id={prefix + "-f-minArea"}
            label="最低坪數"
            value={search.minArea}
            steps={AREA_STEPS}
            fmt={(n) => `${n} 坪`}
            onChange={(v) => onChange({ minArea: v })}
          />
          <NumSelect
            id={prefix + "-f-maxArea"}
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
        <label htmlFor={prefix + "-f-type"} className={groupTitle + " block"}>
          建物類型
        </label>
        <select
          id={prefix + "-f-type"}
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
