import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search, MapPin, ChevronRight } from "lucide-react";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { HERO_IMAGE } from "@/data/images";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import type { TransactionType } from "@/types/listing";

export function HeroSearch() {
  const [mode, setMode] = useState<TransactionType>("sale");
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [budget, price] = useState(0);
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const sale = mode === "sale";
  const match = q.trim().replace(/^臺/, "台");
  const suggestions = match
    ? ADMINISTRATIVE_CITIES.flatMap((c) =>
        [c, ...districtsForCity(c)]
          .filter((d) => (c === d ? c : c + d).includes(match) && (!city || city === c))
          .map((d) => ({ c, d: c === d ? "" : d })),
      ).slice(0, 6)
    : [];
  const tabs = (
    <div className="res-tabs" data-rent={!sale} role="group" aria-label="交易類型">
      {(["sale", "rent"] as const).map((t) => (
        <button
          type="button"
          key={t}
          aria-pressed={mode === t}
          onClick={() => {
            setMode(t);
            price(0);
          }}
        >
          {t === "sale" ? "買屋" : "租屋"}
        </button>
      ))}
    </div>
  );
  return (
    <section className="res-hero">
      <img
        src={HERO_IMAGE}
        srcSet={`/images/residence-small.webp 960w, ${HERO_IMAGE} 1600w`}
        sizes="(max-width: 767px) 320px, 100vw"
        alt="山居建築意象（非實際房源）"
        width={1600}
        height={800}
        fetchPriority="high"
      />
      <div className="res-title">
        <span>ARELVONI / 寓序里</span>
        <h1>
          家的選擇，
          <br />
          不止一種。
        </h1>
        <p lang="en">Discover a better way to live.</p>
      </div>
      <small>AI 建築意象・非實際刊登物件</small>
      <div className="res-float">
        {tabs}
        <button
          className="res-launch"
          disabled={!ready}
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <MapPin size={20} />
          <span>{[city, district, q].filter(Boolean).join(" ") || "想住在哪裡？"}</span>
          <Search size={22} />
        </button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[90dvh] overflow-auto rounded-t-3xl pb-[calc(2rem+env(safe-area-inset-bottom))]"
        >
          <SheetHeader>
            <SheetTitle>找一個喜歡的地方</SheetTitle>
            <SheetDescription>全台 22 縣市・368 鄉鎮市區</SheetDescription>
          </SheetHeader>
          <form
            className="av-hero-form res-form"
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
              navigate({
                to: sale ? "/buy" : "/rent",
                search: {
                  ...(city ? { city } : {}),
                  ...(district ? { district } : {}),
                  ...(q.trim() ? { q: q.trim() } : {}),
                  ...(budget ? { maxPrice: budget } : {}),
                },
              });
            }}
          >
            {tabs}
            <input
              id="q"
              aria-label="關鍵字"
              placeholder="搜尋行政區、標題或物件編號"
              value={q}
              maxLength={50}
              onChange={(e) => setQ(e.target.value)}
            />
            {suggestions.length > 0 && (
              <div>
                {suggestions.map(({ c, d }) => (
                  <button
                    type="button"
                    key={c + d}
                    onClick={() => {
                      setCity(c);
                      setDistrict(d);
                      setQ("");
                    }}
                  >
                    {c} {d}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <select
                id="city"
                aria-label="縣市"
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setDistrict("");
                }}
              >
                <option value="">全部縣市</option>
                {ADMINISTRATIVE_CITIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select
                id="district"
                aria-label="行政區"
                disabled={!city}
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
              >
                <option value="">全部行政區</option>
                {districtsForCity(city).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
            <fieldset>
              <legend>{sale ? "總價上限" : "月租上限"}</legend>
              {(sale ? [0, 10000000, 15000000, 20000000] : [0, 15000, 25000, 35000]).map((v) => (
                <button key={v} type="button" aria-pressed={v === budget} onClick={() => price(v)}>
                  {!v ? "不限" : sale ? v / 10000 + " 萬" : v.toLocaleString("zh-TW") + " 元"}
                </button>
              ))}
            </fieldset>
            <button type="submit">
              搜尋{sale ? "出售" : "出租"}物件 <ChevronRight size={18} />
            </button>
          </form>
        </SheetContent>
      </Sheet>
    </section>
  );
}
