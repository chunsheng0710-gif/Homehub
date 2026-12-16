import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Home } from "lucide-react";
import { getPublicListing, type PublicListing } from "@/lib/public-listings";
import { canDisplayPublicData, publicDetailQuery } from "@/lib/public-cache";
import {
  formatArea,
  formatLayout,
  formatManagementFee,
  formatOptionalArea,
  formatPrice,
} from "@/lib/format";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import { ListingMemberActions } from "@/components/member/ListingMemberActions";
import { ListingInquiry } from "@/components/member/ListingInquiry";
import { ListingReport } from "@/components/member/ListingReport";
import { PropertyInfoSection } from "@/components/property/PropertyInfoSection";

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
      { title: loaderData ? `${loaderData.title}｜HOMEHUB 房域` : "物件資訊｜HOMEHUB 房域" },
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
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <Link to={rent ? "/rent" : "/buy"} className="inline-flex items-center gap-2 py-3 text-sm">
        <ArrowLeft className="size-4" /> 返回搜尋
      </Link>
      <div className="flex aspect-video items-center justify-center gap-2 rounded-2xl bg-muted text-muted-foreground">
        <Home className="size-8" /> 尚無公開照片
      </div>
      <p className="text-sm text-muted-foreground">
        {rent ? "出租" : "出售"}・{PROPERTY_TYPE_NAMES[l.property_type]}
      </p>
      <h1 className="break-words text-2xl font-bold">{l.title}</h1>
      <ListingMemberActions listingId={l.id} />
      <p className="text-3xl font-bold text-primary">
        {formatPrice(l.price_twd, l.transaction_type)}
      </p>
      <p className="break-words text-sm">
        {l.city}
        {l.district}・{l.street_label}
      </p>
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
      <PropertyInfoSection
        title="建物面積與管理費"
        facts={[
          ["主建物", formatOptionalArea(l.main_area_ping)],
          ["附屬建物", formatOptionalArea(l.ancillary_area_ping)],
          ["共有部分", formatOptionalArea(l.shared_area_ping)],
          ["車位面積", formatOptionalArea(l.parking_area_ping)],
          ["每月管理費", formatManagementFee(l.management_fee_monthly, "monthly")],
        ]}
      />
      {rent && (
        <PropertyInfoSection
          title="租賃條件"
          facts={[
            ["押金", l.deposit_months == null ? "未提供" : `${l.deposit_months} 個月`],
            [
              "最短租期",
              l.minimum_lease_months == null ? "未提供" : `${l.minimum_lease_months} 個月`,
            ],
            ["可養寵物", l.pets_allowed == null ? "未提供" : l.pets_allowed ? "可以" : "不可以"],
            [
              "可吸菸",
              l.smoking_allowed == null ? "未提供" : l.smoking_allowed ? "可以" : "不可以",
            ],
          ]}
        />
      )}
      <PropertyInfoSection title="物件介紹">
        <p className="mt-3 whitespace-pre-wrap break-words">{l.description || "未提供"}</p>
      </PropertyInfoSection>
      <ListingInquiry listingId={l.id} />
      <ListingReport listingId={l.id} />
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
