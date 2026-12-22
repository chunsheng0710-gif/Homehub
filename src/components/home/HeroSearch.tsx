import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { HERO_IMAGE } from "@/data/images";
import type { TransactionType } from "@/types/listing";

export function HeroSearch() {
  const [mode, setMode] = useState<TransactionType>("sale");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  return (
    <section className="relative isolate overflow-hidden bg-primary">
      <img
        src={HERO_IMAGE}
        alt="台中城市天際線（示意圖）"
        width={1600}
        height={900}
        fetchPriority="high"
        className="absolute inset-0 -z-10 size-full object-cover object-[65%_center] md:object-center"
      />
      <div className="absolute inset-0 -z-10 bg-hero-overlay" />
      <div className="mx-auto max-w-6xl px-5 pb-12 pt-12 md:pb-24 md:pt-24">
        <p className="text-sm font-medium tracking-[0.2em] text-sky">台灣・TAIWAN</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold leading-tight tracking-tight text-primary-foreground md:text-6xl">
          找到你在台灣的
          <br />
          下一個家
        </h1>
        <p className="mt-4 max-w-lg text-base leading-relaxed text-primary-foreground/90">
          讓理想生活，有跡可循。探索全台 22 縣市的公開買屋與租屋資訊。
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const search = {
              ...(city ? { city } : {}),
              ...(district ? { district } : {}),
              ...(q.trim() ? { q: q.trim() } : {}),
            };
            navigate({ to: mode === "sale" ? "/buy" : "/rent", search });
          }}
          className="mt-8 max-w-2xl rounded-2xl border border-border bg-background p-3 shadow-elevated"
        >
          <div
            className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1"
            role="tablist"
            aria-label="交易類型"
          >
            {(["sale", "rent"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={mode === t}
                onClick={() => setMode(t)}
                className={`min-h-11 rounded-lg py-2.5 text-base font-semibold transition-colors ${mode === t ? "bg-primary text-primary-foreground shadow-sm" : "text-primary/70"}`}
              >
                {t === "sale" ? "買屋" : "租屋"}
              </button>
            ))}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="sr-only" htmlFor="city">
              縣市
            </label>
            <select
              id="city"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                setDistrict("");
              }}
              className="h-12 min-w-0 rounded-xl border border-input bg-background px-4 text-base text-foreground"
            >
              <option value="">全部縣市</option>
              {ADMINISTRATIVE_CITIES.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="district">
              行政區
            </label>
            <select
              id="district"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              disabled={!city}
              className="h-12 min-w-0 rounded-xl border border-input bg-background px-4 text-base text-foreground"
            >
              <option value="">全部行政區</option>
              {districtsForCity(city).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="q">
              關鍵字
            </label>
            <input
              id="q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="輸入路名、社區或關鍵字"
              className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-background px-4 text-base placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Search className="size-4" />
              搜尋
            </button>
          </div>
        </form>
        <p className="mt-4 text-xs text-primary-foreground/85">城市意象示意圖・非實際刊登物件</p>
      </div>
    </section>
  );
}
