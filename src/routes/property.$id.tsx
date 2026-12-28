import { RightsHelp } from "@/components/layout/RightsHelp";
import { MarketPilot } from "@/components/home/MarketPilot";
import { isRegisteredArea } from "@/data/administrative-areas";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { PublicListingPhotos } from "@/components/property/PublicListingPhotos";
import { getPublicListing, type PublicListing } from "@/lib/public-listings";
import { canDisplayPublicData, publicDetailQuery } from "@/lib/public-cache";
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
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.title}｜ARELVONI 寓序里` : "物件資訊｜ARELVONI 寓序里" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
  notFoundComponent: Missing,
  errorComponent: LoadError,
});

function Page() {
  const { id } = Route.useParams();
  const query = useQuery(publicDetailQuery(id));
  if (query.isError) return <Retry onRetry={() => void query.refetch()} />;
  if (!canDisplayPublicData(query)) return <p className="p-8 text-center">正在確認物件公開狀態…</p>;
  if (!query.data) return <Missing />;
  return <PublicDetail listing={query.data} />;
}

function PublicDetail({ listing: l }: { listing: PublicListing }) {
  const rent = l.transaction_type === "rent";
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-5 sm:px-6">
      <Link
        to={rent ? "/rent" : "/buy"}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary"
      >
        <ArrowLeft className="size-4" /> 返回搜尋
      </Link>
      <div className="overflow-hidden rounded-2xl">
        <PublicListingPhotos listingId={l.id} title={l.title} />
      </div>
      <div className="av-surface space-y-3 p-5 sm:p-7">
        <p className="inline-flex rounded-full bg-sky-soft px-3 py-1 text-xs font-semibold text-primary">
          {rent ? "出租" : "出售"}・{PROPERTY_TYPE_NAMES[l.property_type]}
        </p>
        <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">{l.title}</h1>
        <p className="text-3xl font-semibold tracking-tight tabular-nums text-primary sm:text-5xl">
          {formatPrice(l.price_twd, l.transaction_type)}
        </p>
        <p className="break-words text-sm text-muted-foreground">
          {l.city}
          {l.district}・{l.street_label}
        </p>
        <ListingMemberActions listingId={l.id} />
      </div>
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
      <PropertyInfoSection title="物件介紹">
        <p className="mt-3 whitespace-pre-wrap break-words">{l.description || "未提供"}</p>
      </PropertyInfoSection>
      {!rent && l.price_twd !== null && (
        <MortgageCalculator key={l.id} initialPrice={l.price_twd} />
      )}
      {l.city && l.district && isRegisteredArea(l.city, l.district) && (
        <details className="rounded-2xl border">
          <summary className="cursor-pointer p-4 font-semibold text-primary">
            查看{l.district}行情地圖
          </summary>
          <MarketPilot
            key={l.id}
            initialCity={l.city.replace(/^臺/, "台")}
            initialDistrict={l.district.replace(/台/g, "臺")}
          />
        </details>
      )}
      <RightsHelp listingId={l.id} />
      <ListingShare key={l.id} listingId={l.id} />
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
