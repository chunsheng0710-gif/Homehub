import { AdCredit } from "@/components/property/AdCredit";
import { adLines } from "@/lib/ad-credit";
import { report } from "@/lib/listing-completeness";
import { ListingReport } from "@/components/property/ListingReport";
import { ListingReference } from "@/components/property/ListingReference";
import { ListingArea } from "@/components/property/ListingArea";
import { splitDetails } from "@/lib/listing-area";
import { RightsHelp } from "@/components/layout/RightsHelp";
import market from "@/data/market-pilot.json";
import { isRegisteredArea } from "@/data/administrative-areas";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { PublicListingPhotos } from "@/components/property/PublicListingPhotos";
import { getPublicListing, type PublicListing } from "@/lib/public-listings";
import { useListingSnapshot, LISTING_RECHECK_MS } from "@/lib/use-listing-snapshot";
import { publicDetailQuery } from "@/lib/public-cache";
import { formatArea, formatLayout, formatPrice } from "@/lib/format";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import { ListingMemberActions } from "@/components/member/ListingMemberActions";
import { ListingInquiry } from "@/components/member/ListingInquiry";
import { PropertyInfoSection } from "@/components/property/PropertyInfoSection";
import { MortgageCalculator } from "@/components/property/MortgageCalculator";
import { ListingShare } from "@/components/property/ListingShare";

export const Route = createFileRoute("/property/$id")({
  staleTime: 0,
  preloadStaleTime: 0,
  gcTime: 0,
  loader: async ({ params }) => {
    const listing = await getPublicListing(params.id);
    if (!listing) throw notFound();
    return listing;
  },
  head: ({ loaderData }) => {
    const url = loaderData ? "https://arelvoni.onrender.com/property/" + loaderData.id : null;
    const credit = adLines(loaderData?.ad_credit);
    const summary =
      loaderData && credit
        ? credit.join(" · ") +
          "｜" +
          loaderData.city +
          loaderData.district +
          " · " +
          (loaderData.transaction_type === "sale" ? "出售開價" : "月租開價") +
          " " +
          formatPrice(loaderData.price_twd, loaderData.transaction_type) +
          " · " +
          formatArea(loaderData.area_ping)
        : "寓序里｜廣告署名待確認";
    return {
      links: url ? [{ rel: "canonical", href: url }] : [],
      meta: [
        {
          title: loaderData ? `${loaderData.title}｜ARELVONI 寓序里` : "物件資訊｜ARELVONI 寓序里",
        },
        { name: "robots", content: "noindex" },
        ...(url
          ? [
              { name: "description", content: summary },
              { property: "og:url", content: url },
              { property: "og:title", content: "寓序里｜公開物件" },
              { property: "og:description", content: summary },
              { name: "twitter:card", content: "summary" },
            ]
          : []),
      ],
    };
  },
  component: Page,
  notFoundComponent: Missing,
  errorComponent: LoadError,
});

function Page() {
  const { id } = Route.useParams();
  const options = publicDetailQuery(id);
  const query = useQuery({ ...options, refetchInterval: LISTING_RECHECK_MS });
  const listing = useListingSnapshot(query, options.queryKey);
  if (query.isError) return <Retry onRetry={() => void query.refetch()} />;
  if (listing === undefined) return <p className="p-8 text-center">正在確認物件公開狀態…</p>;
  if (!listing) return <Missing />;
  return <PublicDetail key={id} listing={listing} />;
}

function PublicDetail({ listing: l }: { listing: PublicListing }) {
  const details = splitDetails(l.description ?? "");
  const info = report(l);
  const rent = l.transaction_type === "rent";
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-5 sm:px-6">
      <Link
        to={rent ? "/rent" : "/buy"}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary"
      >
        <ArrowLeft className="size-4" /> 返回搜尋
      </Link>
      <div className="grid min-w-0 items-center gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="min-w-0 overflow-hidden rounded-2xl">
          <PublicListingPhotos listingId={l.id} title={l.title} />
        </div>
        <div className="av-surface min-w-0 space-y-3 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex rounded-full bg-sky-soft px-3 py-1 text-xs font-semibold text-primary">
              {rent ? "出租" : "出售"}・{PROPERTY_TYPE_NAMES[l.property_type]}
            </p>
            <a
              href="#disclosure"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"
            >
              補充資訊 {info.percent}% <span aria-hidden="true">↓</span>
            </a>
          </div>
          <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">
            {l.title}
          </h1>
          <AdCredit credit={l.ad_credit} />
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-primary sm:text-5xl">
            {formatPrice(l.price_twd, l.transaction_type)}
          </p>
          <p className="break-words text-sm text-muted-foreground">
            {l.city}
            {l.district}・{l.street_label}
          </p>
          <p className="flex flex-wrap gap-2 text-sm font-medium">
            {[
              formatArea(l.area_ping),
              formatLayout(l.bedrooms, l.living_rooms, l.bathrooms),
              l.building_age_years == null ? "屋齡待確認" : "屋齡 " + l.building_age_years + " 年",
            ].map((x) => (
              <span key={x} className="rounded-xl bg-secondary px-3 py-2">
                {x}
              </span>
            ))}
          </p>
          {!rent && l.area_ping > 0 && (
            <p className="text-sm text-muted-foreground">
              開價約 {(l.price_twd / l.area_ping / 10000).toFixed(1)} 萬／坪 · 依刊登總價與坪數計算
            </p>
          )}
          {l.updated_at && (
            <p className="text-xs text-muted-foreground">
              資料更新 ·{" "}
              {new Date(l.updated_at).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" })}
            </p>
          )}
          <ListingReference id={l.id} />
          <ListingMemberActions listingId={l.id} />
        </div>
      </div>
      <ListingReport key={l.id + l.updated_at} facts={l} />
      <nav aria-label="物件快速導覽" className="flex flex-wrap gap-2 text-sm">
        {[
          ["#home-spec", "房屋資訊"],
          ["#home-area", "周邊機能"],
          ...(!rent ? [["#home-cost", "購屋成本"]] : []),
          ["#contact-agent", "聯絡房仲"],
        ].map(([href, name]) => (
          <a
            key={href}
            href={href}
            className="inline-flex min-h-11 items-center rounded-full bg-secondary px-4 font-semibold"
          >
            {name}
          </a>
        ))}
      </nav>
      <div id="home-spec" className="scroll-mt-24">
        <PropertyInfoSection
          title="房屋資訊"
          facts={[
            ["坪數", formatArea(l.area_ping)],
            ["格局", formatLayout(l.bedrooms, l.living_rooms, l.bathrooms)],
            ["樓層", l.floor === null ? "未提供" : String(l.floor)],
            ["總樓層", l.total_floors === null ? "未提供" : String(l.total_floors)],
            ["屋齡", l.building_age_years === null ? "未提供" : `${l.building_age_years} 年`],
            ["車位", l.has_parking ? "有" : "無"],
          ]}
        />
      </div>
      <PropertyInfoSection title="物件介紹">
        <p className="mt-3 whitespace-pre-wrap break-words">{details.text || "未提供"}</p>
      </PropertyInfoSection>
      <div id="home-area" className="av-surface scroll-mt-24 p-4 sm:p-7">
        <ListingArea
          customRoute
          city={l.city}
          district={l.district}
          street={l.street_label}
          extras={details.extras}
        />
      </div>
      {!rent && l.price_twd !== null && (
        <div id="home-cost" className="scroll-mt-24">
          <MortgageCalculator
            key={l.id + l.price_twd + details.extras.fee}
            initialPrice={l.price_twd}
            management={details.extras.fee}
          />
        </div>
      )}
      {l.city && l.district && isRegisteredArea(l.city, l.district) && (
        <a
          className="intel-stat"
          href={
            "/?" +
            new URLSearchParams({
              view: "market",
              city: l.city.replace(/^臺/, "台"),
              district: l.district.replace(/台/g, "臺"),
            }).toString()
          }
        >
          <span>{l.district} · 區域成交參考</span>
          {l.city.replace(/^臺/, "台") === "台中市" &&
          l.district === "西屯區" &&
          market.years.length ? (
            <strong>
              {market.years.at(-1)?.year} 年住宅大樓每坪中位數{" "}
              {((market.years.at(-1)?.medianPerPing ?? 0) / 10000).toFixed(2)} 萬元 ·{" "}
              {market.years.at(-1)?.sampleCount} 筆
            </strong>
          ) : (
            <strong>目前沒有可核對的區域成交樣本</strong>
          )}
          <span>僅供區域比較，無法計算與本物件的距離</span>
          <b>查看{l.district}行情地圖 →</b>
        </a>
      )}
      <RightsHelp listingId={l.id} />
      <ListingShare key={"share-" + l.id} listingId={l.id} />
      <div id="contact-agent" className="scroll-mt-24">
        <ListingInquiry listingId={l.id} />
      </div>
      <div className="av-contact-rail md:hidden">
        <a
          href="#contact-agent"
          className="flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground"
        >
          聯絡房仲・預約看房
        </a>
      </div>
      <p className="text-sm text-muted-foreground">完整地址與聯絡資訊暫不公開。</p>
    </main>
  );
}

function Missing() {
  return (
    <main className="mx-auto max-w-md space-y-4 p-6 text-center">
      <h1 className="text-xl font-bold">找不到公開物件</h1>
      <p>物件可能已下架、尚未公開或網址有誤。</p>
      <Link to="/buy" className="inline-block underline">
        返回買屋
      </Link>
      <span aria-hidden="true"> · </span>
      <Link to="/rent" className="inline-block underline">
        返回租屋
      </Link>
    </main>
  );
}

function Retry({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="space-y-4 p-8 text-center" role="alert">
      <h1 className="text-xl font-bold">暫時無法載入物件</h1>
      <button type="button" onClick={onRetry} className="rounded-xl border px-5 py-3">
        重新載入
      </button>
    </main>
  );
}

function LoadError() {
  const router = useRouter();
  return <Retry onRetry={() => void router.invalidate()} />;
}
