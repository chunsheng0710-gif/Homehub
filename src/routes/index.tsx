import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Calculator, Map, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useListingSnapshot, LISTING_RECHECK_MS } from "@/lib/use-listing-snapshot";
import { publicSearchQuery } from "@/lib/public-cache";
import { DISTRICTS } from "@/data/districts";
import { CityPulse, ContinueSearch, PriceChanges } from "@/components/home/Discovery";
import { HERO_IMAGE } from "@/data/images";
import { HeroSearch } from "@/components/home/HeroSearch";
import { lazy, Suspense, useState, useRef } from "react";

import { SectionHeading } from "@/components/home/SectionHeading";
import type { PublicListing } from "@/lib/public-listings";
import { PublicListingGrid } from "@/components/listings/PublicListingGrid";

const MarketPilot = lazy(async () => ({
  default: (await import("@/components/home/MarketPilot")).MarketPilot,
}));
const MortgageCalculator = lazy(async () => ({
  default: (await import("@/components/property/MortgageCalculator")).MortgageCalculator,
}));
const featuredSale = publicSearchQuery({}, "sale", 6);
const featuredRent = publicSearchQuery({}, "rent", 6);

export const Route = createFileRoute("/")({
  head: () => ({
    links: [{ rel: "canonical", href: "https://arelvoni.onrender.com/" }],
    meta: [
      { property: "og:url", content: "https://arelvoni.onrender.com/" },
      { title: "ARELVONI 寓序里｜全台買屋・租屋與區域行情" },
      {
        name: "description",
        content: "在寓序里依縣市、行政區與預算找房，查看公開房源、比較區域成交行情並試算房貸。",
      },
      { property: "og:title", content: "ARELVONI 寓序里｜全台買屋・租屋與區域行情" },
      { property: "og:description", content: "依縣市與預算探索買屋、租屋及實價行情。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: new URL(HERO_IMAGE, "https://arelvoni.onrender.com").href },
      { name: "twitter:image", content: new URL(HERO_IMAGE, "https://arelvoni.onrender.com").href },
    ],
  }),
  component: Index,
});

function Index() {
  const location = useLocation();
  const params = new URLSearchParams(location.searchStr);
  const city = params.get("city") || "台中市";
  const district = params.get("district") || (city === "台中市" ? "西屯區" : "");
  const valid = ADMINISTRATIVE_CITIES.includes(city) && districtsForCity(city).includes(district);
  if (params.get("view") === "market" || location.hash === "market-heading")
    return (
      <div className="atlas-page">
        <Suspense
          fallback={
            <div role="status" className="min-h-96 py-10">
              正在載入工具…
            </div>
          }
        >
          <MarketPilot
            key={city + district}
            initialCity={valid ? city : "台中市"}
            initialDistrict={valid ? district : "西屯區"}
          />
        </Suspense>
      </div>
    );
  if (params.get("view") === "loan" || location.hash === "loan")
    return (
      <div className="market-page">
        <a href="/" className="av-kicker">
          ← 返回首頁
        </a>
        <div id="loan">
          <Suspense
            fallback={
              <div role="status" className="min-h-96 py-10">
                正在載入工具…
              </div>
            }
          >
            <MortgageCalculator />
          </Suspense>
        </div>
      </div>
    );
  return <Home />;
}
function HomeFeed({ rows, label }: { rows: PublicListing[]; label: string }) {
  const feed = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  function move(delta: number) {
    const rail = feed.current?.querySelector<HTMLElement>(":scope > .grid");
    const target = rail?.children[page + delta];
    if (!rail || !target) return;
    rail.scrollBy({
      left: target.getBoundingClientRect().left - rail.getBoundingClientRect().left,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <div>
      <div
        ref={feed}
        className="res-feed"
        onScrollCapture={(event) => {
          const rail = event.target;
          if (
            !(rail instanceof HTMLElement) ||
            rail.parentElement !== feed.current ||
            rail.children.length < 2
          )
            return;
          const stride =
            rail.children[1]!.getBoundingClientRect().left -
            rail.children[0]!.getBoundingClientRect().left;
          if (stride > 0)
            setPage(Math.min(rows.length - 1, Math.max(0, Math.round(rail.scrollLeft / stride))));
        }}
      >
        <PublicListingGrid listings={rows} />
      </div>
      {rows.length > 1 && (
        <div className="mt-3 flex items-center justify-between gap-3 md:hidden">
          <button
            type="button"
            aria-label={label + "上一間"}
            disabled={page === 0}
            onClick={() => move(-1)}
            className="size-11 rounded-full grid place-items-center bg-secondary disabled:opacity-40"
          >
            <ChevronLeft className="size-5" />
          </button>
          <div className="flex items-center gap-2 text-sm tabular-nums" aria-live="polite">
            {rows.map((row, i) => (
              <span
                aria-hidden="true"
                key={row.id}
                className={
                  i === page
                    ? "w-5 h-1.5 rounded-full bg-sky-600"
                    : "size-1.5 rounded-full bg-muted-foreground/40"
                }
              />
            ))}{" "}
            {page + 1} / {rows.length}
          </div>
          <button
            type="button"
            aria-label={label + "下一間"}
            disabled={page === rows.length - 1}
            onClick={() => move(1)}
            className="size-11 rounded-full grid place-items-center bg-secondary disabled:opacity-40"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}

function Home() {
  const [order, sort] = useState("latest");
  function sorted(rows: PublicListing[]) {
    return order === "latest"
      ? rows
      : [...rows].sort((a, b) =>
          order === "area" ? (b.area_ping ?? 0) - (a.area_ping ?? 0) : a.price_twd - b.price_twd,
        );
  }
  const [tab, setTab] = useState("all");
  const sale = useQuery({ ...featuredSale, refetchInterval: LISTING_RECHECK_MS });
  const rent = useQuery({ ...featuredRent, refetchInterval: LISTING_RECHECK_MS });
  const saleReady = !!useListingSnapshot(sale, featuredSale.queryKey);
  const rentReady = !!useListingSnapshot(rent, featuredRent.queryKey);
  const both =
    saleReady && rentReady && !!sale.data?.listings.length && !!rent.data?.listings.length;
  return (
    <>
      <HeroSearch />
      {((saleReady && !!sale.data?.listings.length) ||
        (rentReady && !!rent.data?.listings.length)) && (
        <div className="mx-auto max-w-6xl px-5 pt-6 flex flex-wrap gap-3 items-center justify-between">
          <h2 className="font-semibold text-xl">探索新上架</h2>
          <label className="text-sm">
            每類最新 6 件內排序{" "}
            <select
              aria-label="首頁物件排序"
              className="min-h-11 rounded-xl px-2 bg-secondary text-base"
              value={order}
              onChange={(e) => sort(e.target.value)}
            >
              <option value="latest">最新優先</option>
              <option value="price">低價優先</option>
              <option value="area">大坪數優先</option>
            </select>
          </label>
        </div>
      )}
      {both && (
        <div
          role="group"
          aria-label="首頁房源類型"
          className="mx-auto max-w-6xl px-5 pt-6 flex gap-2 scroll-mt-20"
        >
          {["all", "sale", "rent"].map((key, i) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              className="min-h-11 px-5 rounded-full bg-secondary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => setTab(key)}
            >
              {["全部", "出售", "出租"][i]}
            </button>
          ))}
        </div>
      )}
      {(!both || tab !== "rent") && !!sale.data?.listings.length && (
        <section className="mx-auto max-w-6xl px-5 py-7">
          <SectionHeading
            eyebrow="FOR SALE"
            title="最新出售物件"
            action={
              <Link
                to="/buy"
                className="flex shrink-0 items-center gap-1 text-sm font-semibold text-sky-deep"
              >
                看更多
                <ArrowRight className="size-4" />
              </Link>
            }
          />
          {saleReady && sale.data ? (
            <HomeFeed
              key={order + sale.data.listings.map((r) => r.id).join(",")}
              rows={sorted(sale.data.listings)}
              label="出售"
            />
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              {sale.isError ? "暫時無法取得公開物件" : "正在確認公開物件…"}
            </p>
          )}
        </section>
      )}
      {(!both || tab !== "sale") && !!rent.data?.listings.length && (
        <section className="mx-auto max-w-6xl px-5 py-8">
          <SectionHeading
            eyebrow="FOR RENT"
            title="最新出租物件"
            action={
              <Link
                to="/rent"
                className="flex shrink-0 items-center gap-1 text-sm font-semibold text-sky-deep"
              >
                看更多
                <ArrowRight className="size-4" />
              </Link>
            }
          />
          {rentReady && rent.data ? (
            <HomeFeed
              key={order + rent.data.listings.map((r) => r.id).join(",")}
              rows={sorted(rent.data.listings)}
              label="出租"
            />
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              {rent.isError ? "暫時無法取得公開物件" : "正在確認公開物件…"}
            </p>
          )}
        </section>
      )}
      {(sale.isError || rent.isError) && (
        <section className="mx-auto max-w-6xl px-5 py-3" role="status">
          <p className="text-sm">部分房源暫時無法讀取，請稍後再試。</p>
          <button
            type="button"
            disabled={sale.isFetching || rent.isFetching}
            className="min-h-11 font-semibold underline"
            onClick={() => {
              if (sale.isError) void sale.refetch();
              if (rent.isError) void rent.refetch();
            }}
          >
            重新讀取房源
          </button>
        </section>
      )}
      <PriceChanges />
      <ContinueSearch />
      <CityPulse />{" "}
      <section className="res-tools">
        <a href="/?view=market">
          <Map />
          <span>
            <b>地圖找房</b>探索全台 368 區房產地圖
          </span>
          <ArrowRight />
        </a>
        <a href="/?view=loan">
          <Calculator />
          <span>
            <b>房貸試算</b>每月還款與頭期款
          </span>
          <ArrowRight />
        </a>
      </section>
      <section className="mx-auto max-w-6xl px-5 pt-9">
        <SectionHeading eyebrow="CITY GUIDE" title="從一座城市開始" />
        <div className="res-cities">
          {["台北市", "台中市", "高雄市", "台南市", "新北市", "桃園市"].map((city, i) => (
            <Link to="/buy" search={{ city }} key={city}>
              <span>
                {["TAIPEI", "TAICHUNG", "KAOHSIUNG", "TAINAN", "NEW TAIPEI", "TAOYUAN"][i]}
              </span>
              <b>{city}</b>
              <ArrowRight size={18} />
            </Link>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pt-10">
        <SectionHeading eyebrow="EXPLORE" title="探索台中行政區" />
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
          {DISTRICTS.map((d) => (
            <Link
              key={d.id}
              to="/buy"
              search={{ district: d.id }}
              className="av-region-link shrink-0 border border-border px-4 py-3 text-sm font-semibold text-primary hover:border-sky-deep hover:bg-sky-soft"
            >
              {d.name}
            </Link>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-14">
        <div className="rounded-3xl bg-primary px-6 py-10 text-primary-foreground shadow-elevated md:px-12">
          <p className="text-xs font-semibold tracking-[0.2em] text-sky">FOR AGENTS & OWNERS</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">
            你是經紀人或屋主嗎？
          </h2>
          <p className="mt-2 max-w-lg text-primary-foreground/80">
            了解經紀人申請、物件刊登與管理服務。
          </p>
          <Link
            to="/agent"
            className="mt-6 inline-flex rounded-xl bg-sky px-6 py-3 text-sm font-semibold text-primary"
          >
            了解經紀人服務
          </Link>
        </div>
      </section>
    </>
  );
}
