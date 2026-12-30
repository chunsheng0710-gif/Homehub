import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Calculator, Map, ArrowRight } from "lucide-react";
import { canDisplayPublicData, publicSearchQuery } from "@/lib/public-cache";
import { DISTRICTS } from "@/data/districts";
import { CityPulse, ContinueSearch, PriceChanges } from "@/components/home/Discovery";
import { HERO_IMAGE } from "@/data/images";
import { HeroSearch } from "@/components/home/HeroSearch";
import { lazy, Suspense, useState } from "react";

import { SectionHeading } from "@/components/home/SectionHeading";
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
      { title: "ARELVONI 寓序里｜台中買屋・租屋找房平台" },
      {
        name: "description",
        content:
          "ARELVONI 寓序里：從台中出發的買屋、租屋平台，西屯、南屯、北屯、西區、北區、太平好房一次看。",
      },
      { property: "og:title", content: "ARELVONI 寓序里｜台中買屋・租屋找房平台" },
      { property: "og:description", content: "從台中出發的買屋、租屋平台。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: HERO_IMAGE },
      { name: "twitter:image", content: HERO_IMAGE },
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
function Home() {
  const [tab, setTab] = useState("all");
  const sale = useQuery(featuredSale);
  const rent = useQuery(featuredRent);
  const both =
    canDisplayPublicData(sale) &&
    canDisplayPublicData(rent) &&
    !!sale.data?.listings.length &&
    !!rent.data?.listings.length;
  return (
    <>
      <HeroSearch />
      {both && (
        <div
          role="group"
          aria-label="首頁房源類型"
          className="mx-auto max-w-6xl px-5 pt-6 flex gap-2"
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
        <section className="mx-auto max-w-6xl px-5 py-12">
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
          {canDisplayPublicData(sale) && sale.data ? (
            <div className="res-feed">
              <PublicListingGrid listings={sale.data.listings} />
            </div>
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
          {canDisplayPublicData(rent) && rent.data ? (
            <div className="res-feed">
              <PublicListingGrid listings={rent.data.listings} />
            </div>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              {rent.isError ? "暫時無法取得公開物件" : "正在確認公開物件…"}
            </p>
          )}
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
