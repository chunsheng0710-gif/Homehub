import { useEffect, useState } from "react";
import { calculateMortgage } from "@/lib/mortgage";

const currency = (value: number) =>
  new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 }).format(value) + " 元";

const inputClass = "h-12 w-full min-w-0 rounded-xl border bg-background px-3 text-base";

export function MortgageCalculator({ initialPrice = 10000000 }: { initialPrice?: number }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [price, setPrice] = useState(String(initialPrice / 10000));
  const [ratio, setRatio] = useState("80");
  const [annualRate, setAnnualRate] = useState("2.5");
  const [years, setYears] = useState("30");
  const [graceMonths, setGraceMonths] = useState("0");
  const [method, setMethod] = useState<"annuity" | "principal">("annuity");
  const values = [price, ratio, annualRate, years, graceMonths];
  const amount = Number(price) * 10000;
  const loanRatio = Number(ratio);
  const downPayment = amount * (1 - loanRatio / 100);
  let result: ReturnType<typeof calculateMortgage> | null = null;
  if (
    values.every((value) => value.trim() !== "" && Number.isFinite(Number(value))) &&
    loanRatio >= 0 &&
    loanRatio <= 100
  ) {
    try {
      result = calculateMortgage({
        price: amount,
        downPayment,
        annualRate: Number(annualRate),
        years: Number(years),
        graceMonths: Number(graceMonths),
        method,
      });
    } catch {
      // Invalid inputs never display an outdated estimate.
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <h2 className="text-xl font-semibold text-primary">房貸試算</h2>
      <p className="text-sm text-muted-foreground">
        以下為自行設定的試算條件，不代表銀行報價或核貸承諾。
      </p>
      <fieldset disabled={!hydrated} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>房屋總價（萬元）</span>
          <input
            className={inputClass}
            type="number"
            min="0.0001"
            max="1000000"
            step="any"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span>貸款成數（%）</span>
          <input
            className={inputClass}
            type="number"
            min="0"
            max="100"
            step="any"
            value={ratio}
            onChange={(e) => setRatio(e.target.value)}
          />
        </label>
        <label className="flex flex-col justify-center gap-2 text-sm">
          <span>調整貸款比例 · {Number.isFinite(loanRatio) ? loanRatio : 0}%</span>
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            value={Number.isFinite(loanRatio) ? loanRatio : 0}
            onChange={(e) => setRatio(e.target.value)}
            className="min-h-11 w-full accent-sky-deep"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span>年利率（%）</span>
          <input
            className={inputClass}
            type="number"
            min="0"
            max="100"
            step="any"
            value={annualRate}
            onChange={(e) => setAnnualRate(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span>貸款年期（年）</span>
          <input
            className={inputClass}
            type="number"
            min="1"
            max="50"
            step="1"
            value={years}
            onChange={(e) => setYears(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span>寬限期（月）</span>
          <input
            className={inputClass}
            type="number"
            min="0"
            max={Math.max(0, Number(years) * 12 - 1)}
            step="1"
            value={graceMonths}
            onChange={(e) => setGraceMonths(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span>還款方式</span>
          <select
            className={inputClass}
            value={method}
            onChange={(e) => setMethod(e.target.value === "principal" ? "principal" : "annuity")}
          >
            <option value="annuity">本息平均攤還</option>
            <option value="principal">本金平均攤還</option>
          </select>
        </label>
      </fieldset>
      {result && (
        <div
          aria-live="polite"
          className="grid items-center gap-4 rounded-2xl bg-primary p-5 text-primary-foreground sm:grid-cols-2"
        >
          <div>
            <p className="text-xs font-semibold tracking-widest text-sky">MONTHLY PAYMENT</p>
            <p className="mt-2 text-sm text-primary-foreground/80">首期本息月付（寬限期後）</p>
            <p className="mt-1 break-words text-3xl font-semibold tabular-nums">
              {currency(result.firstPayment)}
            </p>
          </div>
          <div className="space-y-3">
            <svg
              role="img"
              aria-label="頭期款與貸款比例圖"
              viewBox="0 0 100 100"
              className="mx-auto w-32"
            >
              <circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" strokeWidth="12" />
              <circle
                cx="50"
                cy="50"
                r="39"
                fill="none"
                strokeWidth="12"
                pathLength="100"
                strokeDasharray={`${loanRatio} 100`}
                transform="rotate(-90 50 50)"
                className="stroke-sky"
              />
              <text x="50" y="48" textAnchor="middle" className="fill-current text-[14px]">
                {loanRatio}%
              </text>
              <text x="50" y="62" textAnchor="middle" className="fill-current text-[9px]">
                貸款成數
              </text>
            </svg>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
              <span className="text-sky">貸款 {loanRatio}%</span>
              <span>頭期款 {Number((100 - loanRatio).toFixed(4))}%</span>
            </div>
          </div>
        </div>
      )}
      {result ? (
        <dl aria-live="polite" className="grid gap-3 rounded-xl bg-secondary p-4 text-sm">
          {[
            ["頭期款", downPayment],
            ["貸款金額", result.loan],
            ["寬限期每月利息", result.gracePayment],
            ["末期月付", result.lastPayment],
            ["總利息", result.totalInterest],
            ["總還款（不含頭期款）", result.totalRepayment],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-1">
              <dt>{label}</dt>
              <dd className="font-semibold tabular-nums">{currency(Number(value))}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          請輸入有效數值，寬限期須短於貸款總年期。
        </p>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        假設固定利率、每月還款、寬限期包含在總年期內且僅繳利息；未計入稅費、保險、手續費及利率變動。金額四捨五入至元，試算不收集或傳送個人資料。
      </p>
    </section>
  );
}
