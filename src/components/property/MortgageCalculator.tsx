import { useEffect, useState } from "react";
import { calculateMortgage } from "@/lib/mortgage";

const currency = (value: number) =>
  new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 }).format(value) + " 元";

const inputClass = "h-12 w-full min-w-0 rounded-xl border bg-background px-3 text-base";

export function MortgageCalculator({
  initialPrice = 10000000,
  management,
}: {
  initialPrice?: number;
  management?: string;
}) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [price, setPrice] = useState(String(initialPrice / 10000));
  const [ratio, setRatio] = useState("80");
  const [annualRate, setAnnualRate] = useState("2.5");
  const [years, setYears] = useState("30");
  const [graceMonths, setGraceMonths] = useState("0");
  const [method, setMethod] = useState<"annuity" | "principal">("annuity");
  const [month, setMonth] = useState(1);
  const [fee, setFee] = useState(management ?? "");
  const [annual, setAnnual] = useState("");
  const [separate, split] = useState(false);
  const [tax, updateTax] = useState("");
  const [insurance, updateInsurance] = useState("");
  const [maintenance, updateMaintenance] = useState("");
  const [setup, setSetup] = useState("");
  const costOk = (v: string) => /^\d{1,9}$/.test(v);
  const yearly = separate
    ? [tax, insurance, maintenance].every(costOk)
      ? Number(tax) + Number(insurance) + Number(maintenance)
      : null
    : costOk(annual)
      ? Number(annual)
      : null;
  const monthly = costOk(fee) && yearly !== null ? Number(fee) + yearly / 12 : null;
  const [income, setIncome] = useState("");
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

  const point = result?.schedule[Math.min(month, result.schedule.length) - 1];
  const alternate =
    result &&
    calculateMortgage({
      price: amount,
      downPayment,
      annualRate: Number(annualRate),
      years: Number(years),
      graceMonths: Number(graceMonths),
      method: method === "annuity" ? "principal" : "annuity",
    });
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <h2 className="text-xl font-semibold text-primary">房貸試算</h2>
      <details className="rounded-xl bg-secondary/60 p-4">
        <summary className="cursor-pointer py-2 font-semibold">加計管理費與購屋成本</summary>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={separate} onChange={(e) => split(e.target.checked)} />
          分項估算年費
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: "管理費（元／月）", v: fee, set: setFee },
            ...(separate
              ? [
                  { label: "稅費（元／年）", v: tax, set: updateTax },
                  { label: "保險（元／年）", v: insurance, set: updateInsurance },
                  { label: "維護（元／年）", v: maintenance, set: updateMaintenance },
                ]
              : [{ label: "稅費、保險與維護（元／年）", v: annual, set: setAnnual }]),
            { label: "裝潢與一次性支出（元）", v: setup, set: setSetup },
          ].map(({ label, v, set }) => (
            <label key={label} className="text-sm">
              {label}
              <input
                inputMode="numeric"
                className={inputClass}
                value={v}
                placeholder="請自行估算"
                maxLength={9}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          ))}
        </div>
        <p className="mt-3 text-sm">
          {management ? "管理費預填刊登者資料，可自行調整。" : ""}請輸入整數，無費用請填
          0。只計入已列支出，未含其他交易費用。
        </p>
        <div className="mt-3 grid gap-3 font-semibold sm:grid-cols-2" aria-live="polite">
          <p>
            寬限期後首月總持有成本約
            <br />
            {result && monthly !== null
              ? currency(result.firstPayment + monthly)
              : "待補齊月費與年費"}
          </p>
          <p>
            頭期款加一次性支出
            <br />
            {result && costOk(setup) ? currency(downPayment + Number(setup)) : "待補齊一次性支出"}
          </p>
        </div>
      </details>
      <p className="text-sm text-muted-foreground">
        以下為自行設定的試算條件，不代表銀行報價或核貸承諾。
      </p>
      {result && (
        <div
          aria-live="polite"
          className="grid items-center gap-4 rounded-2xl bg-[#0B1B32] p-5 text-white sm:grid-cols-2"
        >
          <div>
            <p className="text-xs font-semibold tracking-widest text-[#87CEFA]">MONTHLY PAYMENT</p>
            <p className="mt-2 text-sm text-white/85">首期本息月付（寬限期後）</p>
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
              <span className="text-[#87CEFA]">貸款 {loanRatio}%</span>
              <span>頭期款 {Number((100 - loanRatio).toFixed(4))}%</span>
            </div>
          </div>
        </div>
      )}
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
          <input
            type="range"
            className="min-h-11 w-full accent-primary"
            min="0"
            max={Math.min(100, Math.max(10, Math.ceil(Number(annualRate) || 0)))}
            step="0.05"
            aria-label="調整年利率"
            value={annualRate || "0"}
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
          <input
            type="range"
            className="min-h-11 w-full accent-primary"
            min="1"
            max="50"
            step="1"
            aria-label="調整年期"
            value={years || "1"}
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
      {result && point && alternate && (
        <section
          aria-label="還款分析"
          className="space-y-4 rounded-2xl bg-secondary p-4 text-sm tabular-nums"
        >
          <h3 className="text-lg font-semibold">剩餘本金走勢</h3>
          <div className="relative">
            <svg role="img" aria-label="逐月剩餘貸款曲線" className="w-full" viewBox="0 0 300 105">
              <path d="M5 98H295" className="stroke-border" />
              <polyline
                fill="none"
                strokeWidth="2.5"
                className="stroke-primary"
                points={[
                  [5, result.loan ? 8 : 98],
                  ...result.schedule.map((row) => [
                    5 + (290 * row.month) / result.schedule.length,
                    98 - (90 * row.balance) / (result.loan || 1),
                  ]),
                ]
                  .map((pair) => pair.join(","))
                  .join(" ")}
              />
              <circle
                r="5"
                className="fill-sky-deep stroke-background"
                cx={5 + (290 * point.month) / result.schedule.length}
                cy={98 - (90 * point.balance) / (result.loan || 1)}
              />
            </svg>
            <input
              aria-label="查看還款月份"
              className="min-h-11 w-full accent-primary"
              type="range"
              min="1"
              max={result.schedule.length}
              value={point.month}
              onChange={(e) => setMonth(Number(e.target.value))}
            />
          </div>
          <div aria-live="polite" className="space-y-2">
            <p className="font-semibold">
              第 {point.month} 期 · 剩餘本金 {currency(point.balance)}
            </p>
            <p>
              當月本金 {currency(point.principal)} ｜ 利息 {currency(point.interest)}
            </p>
            {monthly !== null && (
              <p>
                第 {point.month} 期總持有成本 {currency(point.payment + monthly)}
                （含管理費及年費月均分攤）
              </p>
            )}
            {point.payment > 0 && (
              <progress
                aria-label="當月本金占還款比例"
                className="w-full accent-primary"
                max={point.payment}
                value={point.principal}
              />
            )}
          </div>
          <details>
            <summary className="cursor-pointer py-3 font-semibold">比較兩種還款方式</summary>
            {[result, alternate].map((plan, i) => (
              <div key={i} className="py-2">
                <b>
                  {(i === 0) === (method === "annuity") ? "本息平均攤還" : "本金平均攤還"}
                  {i === 0 ? " · 目前方案" : ""}
                </b>
                <p>
                  寬限期後首月 {currency(plan.firstPayment)} · 總利息 {currency(plan.totalInterest)}
                </p>
                {monthly !== null && <p>含持有費用首月 {currency(plan.firstPayment + monthly)}</p>}
              </div>
            ))}
          </details>
          <label className="block">
            家庭月收入（元，選填）
            <input
              className={inputClass}
              type="number"
              min="1"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
            />
          </label>
          {Number(income) > 0 && Number.isFinite((result.firstPayment * 100) / Number(income)) && (
            <p>
              寬限期後首月還款占收入 {((result.firstPayment * 100) / Number(income)).toFixed(1)}
              %，未計其他負債與日常開支。
              {monthly !== null &&
                Number.isFinite(((result.firstPayment + monthly) * 100) / Number(income)) && (
                  <span className="block">
                    含管理費與年費後占收入{" "}
                    {(((result.firstPayment + monthly) * 100) / Number(income)).toFixed(1)}%
                  </span>
                )}
            </p>
          )}
        </section>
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
