import { createFileRoute, Link, notFound, useCanGoBack, useRouter } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Phone, MessageCircle, Info, Home, UserRound } from "lucide-react";
import { getAgent, getListing, locationLabel } from "@/lib/listings";
import {
  formatArea,
  formatLayout,
  formatPrice,
  formatOptionalArea,
  formatManagementFee,
  formatListingDate,
} from "@/lib/format";
import { DISTRICTS, PROPERTY_TYPE_NAMES } from "@/data/districts";
import { PhotoGallery } from "@/components/property/PhotoGallery";
import { PropertyInfoSection } from "@/components/property/PropertyInfoSection";
import { Button } from "@/components/ui/button";
import { SampleBadge } from "@/components/listings/SampleBadge";
import { useState } from "react";

const listingQuery = (id: string) =>
  queryOptions({
    queryKey: ["listing", id],
    queryFn: async () => {
      const l = await getListing(id);
      if (!l) throw notFound();
      return l;
    },
  });

export const Route = createFileRoute("/property/$id")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(listingQuery(params.id)),
  head: ({ loaderData }) => {
    const title = loaderData
      ? `${loaderData.title}（範例物件）｜HOMEHUB 房域`
      : "找不到物件｜HOMEHUB 房域";
    const description = loaderData
      ? `虛構範例物件：${loaderData.title}，${formatPrice(loaderData.price, loaderData.transactionType)}，${formatArea(loaderData.areaPing)}。查看建物、車位與示範房仲資訊。`
      : "這個 HOMEHUB 範例物件不存在，請返回買屋或租屋搜尋。";
    const image = loaderData?.images[0];
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        ...(image?.startsWith("https://")
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
            ]
          : []),
        ...(!loaderData ? [{ name: "robots", content: "noindex" }] : []),
      ],
    };
  },
  component: Page,
  notFoundComponent: NotFound,
  errorComponent: NotFound,
});

const NA = "未提供";
const inclusion = (value?: boolean | null) => (value == null ? NA : value ? "已包含" : "未包含");

function Page() {
  const { id } = Route.useParams();
  const { data: l } = useSuspenseQuery(listingQuery(id));
  const agent = getAgent(l.agentId);
  const isRent = l.transactionType === "rent";
  const [notice, setNotice] = useState(false);
  const basicFacts: [string, string][] = [
    ["城市與行政區", locationLabel(l)],
    ["格局", formatLayout(l.bedrooms, l.livingRooms, l.bathrooms)],
    ["建物類型", PROPERTY_TYPE_NAMES[l.propertyType] ?? NA],
    ["社區名稱", l.communityName || NA],
  ];
  const buildingFacts: [string, string][] = [
    ["物件坪數", formatOptionalArea(l.areaPing)],
    ["主建物面積", formatOptionalArea(l.mainBuildingAreaPing)],
    ["附屬建物面積", formatOptionalArea(l.accessoryBuildingAreaPing)],
    ["公設面積", formatOptionalArea(l.sharedAreaPing)],
    ["土地面積", formatOptionalArea(l.landAreaPing)],
    [
      "樓層",
      Number.isFinite(l.floor) && Number.isFinite(l.totalFloors)
        ? `${l.floor} 樓 / 共 ${l.totalFloors} 樓`
        : NA,
    ],
    ["屋齡", Number.isFinite(l.buildingAgeYears) ? `${l.buildingAgeYears} 年` : NA],
    ["建築構造", l.buildingStructure || NA],
    ["登記用途", l.registeredUsage || NA],
  ];
  const parkingFacts: [string, string][] = [
    ["車位", l.hasParking === undefined ? NA : l.hasParking ? "有車位" : "無車位"],
    ["車位類型", l.parkingType || NA],
    ["車位數量", l.parkingSpaces != null ? `${l.parkingSpaces} 個` : NA],
    [isRent ? "車位費用是否含於月租" : "車位價格是否含於售價", inclusion(l.parkingPriceIncluded)],
    ["管理費", formatManagementFee(l.managementFeeTwd, l.managementFeeFrequency)],
    ...(isRent
      ? [["管理費是否含於月租", inclusion(l.managementFeeIncludedInRent)] as [string, string]]
      : []),
  ];
  const agentFacts: [string, string][] = [
    ["房仲姓名（虛構）", agent?.name || NA],
    ["經紀業名稱（示範）", agent?.company || NA],
    ["分店名稱", agent?.branchName || NA],
    ["資格類型", agent?.qualificationType || NA],
    ["證照字號", agent?.credentialNumber || NA],
    [
      "驗證狀態",
      agent?.isSample
        ? "未驗證（虛構示範）"
        : agent?.verificationStatus === "verified"
          ? "已驗證"
          : "未驗證",
    ],
    ["公開電話", agent?.publicPhone || NA],
    ["公開電子郵件", agent?.publicEmail || NA],
    [
      "服務行政區",
      agent?.serviceDistrictIds
        ?.map((district) => DISTRICTS.find((d) => d.id === district)?.name)
        .filter(Boolean)
        .join("、") || NA,
    ],
  ];
  return (
    <div className="mx-auto max-w-6xl pb-12 md:px-5 md:pt-6">
      <div className="px-5 py-3 md:px-0">
        <BackButton isRent={isRent} />
      </div>
      <PhotoGallery
        images={l.images}
        title={l.title}
        badge={
          <span className="flex gap-1.5">
            <SampleBadge />
            <span className="rounded-full bg-primary/90 px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">
              {isRent ? "出租" : "出售"}
            </span>
          </span>
        }
      />
      <div className="px-5 md:px-0 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
        <div className="min-w-0">
          <div
            role="note"
            className="mt-5 flex gap-2 rounded-xl border border-sky-deep/30 bg-sky-soft p-3 text-sm text-primary"
          >
            <Info className="mt-0.5 size-4 shrink-0" />
            <p>
              <strong>範例物件：</strong>這是虛構的示範資料，房屋、地址、經紀人與電話都不是真的。
            </p>
          </div>
          <p className="mt-5 text-3xl font-bold tracking-tight text-primary tabular-nums">
            {formatPrice(l.price, l.transactionType)}
          </p>
          <h1 className="mt-1 text-xl font-bold text-foreground md:text-2xl">{l.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{locationLabel(l)}</p>
          <PropertyInfoSection title="基本資訊" facts={basicFacts} />
          <PropertyInfoSection title="建物與坪數" facts={buildingFacts}>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              原有物件坪數未標註是否含公設或車位；未提供的面積不代表 0 坪。
            </p>
          </PropertyInfoSection>
          <PropertyInfoSection title="車位與管理費" facts={parkingFacts} />
          <PropertyInfoSection
            title="設備與房屋特色"
            facts={[
              ["設備與公共設施（範例）", l.facilities?.join("、") || NA],
              ["房屋特色（範例）", l.features?.join("、") || NA],
            ]}
          >
            <h3 className="mt-5 font-semibold text-primary">物件介紹</h3>
            <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-foreground/85">
              {l.description || NA}
            </p>
          </PropertyInfoSection>
          <PropertyInfoSection title="房仲與經紀業資訊" facts={agentFacts}>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              房仲與經紀業皆為虛構範例，未進行身分或資格驗證；沒有真實證照與可聯絡資料。
            </p>
          </PropertyInfoSection>
          <PropertyInfoSection
            title="刊登資訊"
            facts={[
              ["範例物件編號", l.id],
              ["交易類型", isRent ? "出租" : "出售"],
              ["刊登日期（範例）", formatListingDate(l.listedAt)],
              ["更新日期", formatListingDate(l.updatedAt)],
              ["資料性質", "虛構範例物件・非真實刊登"],
            ]}
          />
        </div>
        <aside className="mt-8 lg:mt-5">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card lg:sticky lg:top-24">
            <p className="text-xs font-semibold tracking-[0.2em] text-sky-deep">虛構經紀人</p>
            {agent?.photoUrl ? (
              <img
                src={agent.photoUrl}
                alt={`${agent.name}（虛構房仲範例照片）`}
                width={64}
                height={64}
                className="mt-3 size-16 rounded-full object-cover"
              />
            ) : (
              <div className="mt-3 flex items-center gap-3 text-sm text-muted-foreground">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary">
                  <UserRound className="size-6" />
                </span>
                照片未提供
              </div>
            )}
            <p className="mt-2 break-words text-lg font-bold text-primary">{agent?.name ?? NA}</p>
            <p className="text-sm text-muted-foreground">{agent?.company ?? NA}</p>
            <p className="mt-1 text-sm text-muted-foreground">示範電話：{agent?.phone ?? NA}</p>
            <p className="mt-1 text-sm text-muted-foreground">未驗證・電話非真實聯絡方式</p>
            <div className="mt-4 grid gap-2">
              <Button
                type="button"
                onClick={() => setNotice(true)}
                aria-disabled="true"
                className="h-12 rounded-full bg-primary/50 text-sm font-semibold text-primary-foreground"
              >
                <Phone className="size-4" />
                撥打電話（示範）
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setNotice(true)}
                aria-disabled="true"
                className="h-12 rounded-full border-border text-sm font-semibold text-primary/60"
              >
                <MessageCircle className="size-4" />
                傳送訊息（示範）
              </Button>
            </div>
            <p role="status" className="mt-3 text-xs text-muted-foreground">
              {notice ? "聯絡功能尚未開放，這是示範按鈕，不會送出任何訊息。" : "聯絡功能尚未開放。"}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function BackButton({ isRent }: { isRent?: boolean }) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const cls =
    "inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-primary";
  if (canGoBack)
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => router.history.back()}
        className={`${cls} h-auto shadow-none`}
      >
        <ArrowLeft className="size-4" />
        返回搜尋結果
      </Button>
    );
  return (
    <Link to={isRent ? "/rent" : "/buy"} className={cls}>
      <ArrowLeft className="size-4" />
      {isRent ? "返回租屋搜尋" : "返回買屋搜尋"}
    </Link>
  );
}

function NotFound() {
  return (
    <div className="mx-auto max-w-md px-5 py-20 text-center">
      <Home className="mx-auto size-10 text-sky-deep" />
      <h1 className="mt-4 text-xl font-bold text-primary">找不到這個物件</h1>
      <p className="mt-2 text-sm text-muted-foreground">這個範例物件可能不存在，或網址有誤。</p>
      <div className="mt-6 flex justify-center gap-2">
        <Link
          to="/buy"
          className="rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
        >
          看出售物件
        </Link>
        <Link
          to="/rent"
          className="rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary"
        >
          看出租物件
        </Link>
      </div>
    </div>
  );
}
