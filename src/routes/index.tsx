import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, Map, Users, ArrowRight } from "lucide-react";
import { canDisplayPublicData, publicSearchQuery } from "@/lib/public-cache";
import { DISTRICTS } from "@/data/districts";
import { HERO_IMAGE } from "@/data/images";
import { HeroSearch } from "@/components/home/HeroSearch";
import { MarketPilot } from "@/components/home/MarketPilot";
import { MortgageCalculator } from "@/components/property/MortgageCalculator";
import { SectionHeading } from "@/components/home/SectionHeading";
import { PublicListingGrid } from "@/components/listings/PublicListingGrid";

const featuredSale = publicSearchQuery({}, "sale", 3);
const featuredRent = publicSearchQuery({}, "rent", 3);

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

const VALUES = [
  { icon: Map, title: "深耕台中", text: "依行政區整理物件，從七期到太平都清楚好找。" },
  { icon: ShieldCheck, title: "資訊透明", text: "價格、坪數、格局一目了然，比較更安心。" },
  { icon: Users, title: "連結專業", text: "買方、租客、屋主與經紀人在同一個平台相遇。" },
];

function Index() {
  const sale = useQuery(featuredSale);
  const rent = useQuery(featuredRent);
  return (
    <>
      <HeroSearch />
      <div className="mx-auto max-w-6xl px-5">
        <a
          href="#market-heading"
          className="inline-flex min-h-12 items-center gap-2 font-semibold text-primary"
        >
          <Map aria-hidden="true" className="size-5" />
          探索全台 368 區房產地圖
        </a>
      </div>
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
          <PublicListingGrid listings={sale.data.listings} />
        ) : (
          <p className="py-6 text-sm text-muted-foreground">
            {sale.isError ? "暫時無法取得公開物件" : "正在確認公開物件…"}
          </p>
        )}
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-12">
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
          <PublicListingGrid listings={rent.data.listings} />
        ) : (
          <p className="py-6 text-sm text-muted-foreground">
            {rent.isError ? "暫時無法取得公開物件" : "正在確認公開物件…"}
          </p>
        )}
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-12">
        <MortgageCalculator />
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-12">
        <MarketPilot />
      </section>
      <section className="bg-secondary/60">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 py-14 md:grid-cols-3">
          {VALUES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="av-surface p-5 md:p-6">
              <span className="grid size-11 place-items-center rounded-xl bg-sky-soft text-primary">
                <Icon className="size-5" />
              </span>
              <h3 className="mt-4 text-lg font-semibold text-primary">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
            </div>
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
