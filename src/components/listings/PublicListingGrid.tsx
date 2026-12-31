import { publicStreet } from "@/lib/listing-area";
import { AdCredit } from "@/components/property/AdCredit";
import { ReportBadge } from "@/components/property/ListingReport";
import { report } from "@/lib/listing-completeness";
import { ListingMemberActions } from "@/components/member/ListingMemberActions";
import { Layers, Car, Maximize2, BedDouble } from "lucide-react";
import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Link } from "@tanstack/react-router";
import { SearchX } from "lucide-react";
import { PublicListingPhotos } from "@/components/property/PublicListingPhotos";
import { formatArea, formatLayout, formatPrice } from "@/lib/format";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import type { PublicListing } from "@/lib/public-listings";
import type { SearchParams } from "@/lib/search-params";
import { rememberSearchScroll } from "@/lib/search-return";

function captureSearchReturn(event: React.MouseEvent, fromSearch?: SearchParams) {
  if (
    fromSearch &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
    rememberSearchScroll();
}

export function PublicListingGrid({
  listings,
  tools = false,
  returnSearch,
}: {
  listings: PublicListing[];
  tools?: boolean;
  returnSearch?: SearchParams | undefined;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const selected = listings.filter((row) => selection.includes(row.id));
  const shown = preview === "compare" ? selected : listings.filter((row) => row.id === preview);
  const enough = preview === "compare" ? shown.length >= 2 : shown.length === 1;
  if (!listings.length)
    return (
      <div className="av-empty px-5 py-8 text-center">
        <span className="av-empty-icon">
          <SearchX className="size-7" aria-hidden="true" />
        </span>
        <p className="mt-3 text-sm font-semibold text-primary">目前沒有符合條件的公開物件。</p>
        <p className="mt-1 text-xs text-muted-foreground">以房仲實際上架的資訊為準。</p>
      </div>
    );
  return (
    <>
      {tools && selected.length > 0 && (
        <div className="sticky top-20 z-20 mb-3 flex items-center justify-between gap-1 rounded-2xl border bg-background p-2 shadow-lg">
          <button type="button" className="min-h-11 px-2 text-sm" onClick={() => setSelection([])}>
            清空
          </button>
          <button
            type="button"
            disabled={selected.length < 2}
            className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            onClick={() => setPreview("compare")}
          >
            {selected.length === 1 ? "再選一件比較" : "比較 " + selected.length + " 件物件"}
          </button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((l) => (
          <article
            key={l.id}
            className="av-listing-card relative min-w-0 overflow-hidden border transition-shadow"
          >
            <div className="relative z-10">
              <PublicListingPhotos listingId={l.id} title={l.title} cover />
              <ListingMemberActions listingId={l.id} compact />
            </div>
            <div className="space-y-2 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-2xl font-semibold tracking-tight tabular-nums text-primary">
                  {formatPrice(l.price_twd, l.transaction_type)}
                </p>
                <span className="rounded-full bg-sky-soft px-3 py-1 text-xs font-semibold text-primary">
                  {l.transaction_type === "sale" ? "出售開價" : "月租開價"}
                </span>
              </div>
              <h3 className="break-words text-base font-semibold leading-snug">
                <Link
                  to="/property/$id"
                  params={{ id: l.id }}
                  search={returnSearch ? { returnSearch } : {}}
                  state={returnSearch ? { productSearchOrigin: true } : {}}
                  onClick={(event) => captureSearchReturn(event, returnSearch)}
                  className="after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {l.title}
                </Link>
              </h3>
              <p className="break-words text-sm text-muted-foreground">
                {l.city}
                {l.district}・{publicStreet(l.city, l.district, l.street_label)}
              </p>

              <div className="av-listing-facts flex flex-wrap gap-3 text-sm">
                <span>
                  <Maximize2 />
                  {formatArea(l.area_ping)}
                </span>
                <span>
                  <BedDouble />
                  {formatLayout(l.bedrooms, l.living_rooms, l.bathrooms)}
                </span>
                {l.floor != null && (
                  <span>
                    <Layers />
                    {l.floor} 樓
                  </span>
                )}
                {l.has_parking && (
                  <span>
                    <Car />
                    車位
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {PROPERTY_TYPE_NAMES[l.property_type]}
                {l.transaction_type === "sale" &&
                  l.area_ping > 0 &&
                  " · 開價約 " + (l.price_twd / l.area_ping / 10000).toFixed(1) + " 萬／坪"}
                {l.published_at &&
                  " · " +
                    new Date(l.published_at).toLocaleDateString("zh-TW", {
                      timeZone: "Asia/Taipei",
                    }) +
                    " 刊登"}
              </p>
              <AdCredit credit={l.ad_credit} />
              <ReportBadge facts={l} />
              {tools && (
                <div className="relative z-10 grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    className="min-h-11 rounded-xl bg-secondary text-sm font-semibold"
                    onClick={() => setPreview(l.id)}
                  >
                    快速預覽
                  </button>
                  <button
                    type="button"
                    aria-pressed={selection.includes(l.id)}
                    disabled={selected.length >= 4 && !selection.includes(l.id)}
                    className="min-h-11 rounded-xl border text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50"
                    onClick={() =>
                      setSelection((ids) =>
                        ids.includes(l.id)
                          ? ids.filter((id) => id !== l.id)
                          : [...ids, l.id].slice(0, 4),
                      )
                    }
                  >
                    {selection.includes(l.id) ? "移除比較" : "加入比較"}
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      {tools && (
        <Sheet
          open={Boolean(preview) && enough}
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
        >
          <SheetContent
            side="bottom"
            className="max-h-[86dvh] overflow-y-auto rounded-t-3xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader>
              <SheetTitle>{preview === "compare" ? "物件比較" : "房源快速預覽"}</SheetTitle>
              <SheetDescription>
                本頁公開物件 · 比較最多 4 件，變更搜尋時重新選取。
              </SheetDescription>
            </SheetHeader>
            {preview === "compare" ? (
              <CompareTable rows={shown} returnSearch={returnSearch} />
            ) : (
              <div className="mx-auto w-full max-w-lg">
                {shown.map((row) => (
                  <section
                    key={row.id}
                    className="min-w-0 space-y-2 break-words rounded-2xl bg-secondary p-3"
                  >
                    <PublicListingPhotos listingId={row.id} title={row.title} cover />
                    <h3 className="font-semibold">{row.title}</h3>
                    <p className="text-base font-bold tabular-nums text-primary">
                      {formatPrice(row.price_twd, row.transaction_type)}
                    </p>
                    <p className="text-sm">
                      {row.city}
                      {row.district}
                    </p>
                    <AdCredit credit={row.ad_credit} />
                    <ReportBadge facts={row} />
                    <dl className="space-y-2 text-sm">
                      {[
                        ...report(row)
                          .rows.filter((x) =>
                            [
                              "管理費",
                              "主要採光面",
                              "漏水紀錄",
                              "壁癌現況",
                              "增建情形",
                              "租約現況",
                              "可交屋時間",
                            ].includes(x.label),
                          )
                          .map((x) => [x.label, x.value]),
                        ["坪數", formatArea(row.area_ping)],
                        ["格局", formatLayout(row.bedrooms, row.living_rooms, row.bathrooms)],
                        ["樓層", row.floor === null ? "未提供" : row.floor + " 樓"],
                        [
                          "屋齡",
                          row.building_age_years === null
                            ? "未提供"
                            : row.building_age_years + " 年",
                        ],
                        [
                          "車位",
                          row.has_parking === null ? "未提供" : row.has_parking ? "有" : "無",
                        ],
                      ].map(([label, value]) => (
                        <div key={label} className="border-t pt-1">
                          <dt className="text-xs text-muted-foreground">{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <Link
                      to="/property/$id"
                      params={{ id: row.id }}
                      search={returnSearch ? { returnSearch } : {}}
                      state={returnSearch ? { productSearchOrigin: true } : {}}
                      onClick={(event) => captureSearchReturn(event, returnSearch)}
                      className="flex min-h-11 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
                    >
                      查看詳情
                    </Link>
                  </section>
                ))}
              </div>
            )}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}

function CompareTable({
  rows,
  returnSearch,
}: {
  rows: PublicListing[];
  returnSearch?: SearchParams | undefined;
}) {
  const reports = rows.map((row) => report(row));
  const fields = [
    "管理費",
    "主要採光面",
    "漏水紀錄",
    "壁癌現況",
    "增建情形",
    "租約現況",
    "可交屋時間",
  ];
  const lines: { label: string; values: string[] }[] = [
    { label: "開價", values: rows.map((r) => formatPrice(r.price_twd, r.transaction_type)) },
    { label: "地區", values: rows.map((r) => r.city + r.district) },
    { label: "坪數", values: rows.map((r) => formatArea(r.area_ping)) },
    {
      label: "格局",
      values: rows.map((r) => formatLayout(r.bedrooms, r.living_rooms, r.bathrooms)),
    },
    { label: "樓層", values: rows.map((r) => (r.floor == null ? "未提供" : r.floor + " 樓")) },
    {
      label: "屋齡",
      values: rows.map((r) =>
        r.building_age_years == null ? "未提供" : r.building_age_years + " 年",
      ),
    },
    {
      label: "車位",
      values: rows.map((r) => (r.has_parking == null ? "未提供" : r.has_parking ? "有" : "無")),
    },
    ...fields.map((label) => ({
      label,
      values: reports.map((r) => {
        const field = r.rows.find((x) => x.label === label);
        if (!field) return "未提供";
        return (
          field.value + (field.state === "待確認" && field.value !== field.state ? " · 待確認" : "")
        );
      }),
    })),
  ];
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-xs text-muted-foreground">左右滑動比較；刊登者提供的資訊仍須核對。</p>
      <div
        className="max-w-full overflow-x-auto rounded-xl border"
        tabIndex={0}
        role="region"
        aria-label="物件比較表"
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 min-w-24 bg-card p-3">
                項目
              </th>
              {rows.map((row) => (
                <th
                  scope="col"
                  key={row.id}
                  className="min-w-40 max-w-64 break-words border-l bg-secondary p-3 align-top"
                >
                  <p className="mb-2">{row.title}</p>
                  <AdCredit credit={row.ad_credit} />
                  <Link
                    to="/property/$id"
                    params={{ id: row.id }}
                    search={returnSearch ? { returnSearch } : {}}
                    state={returnSearch ? { productSearchOrigin: true } : {}}
                    onClick={(event) => captureSearchReturn(event, returnSearch)}
                    className="mt-2 flex min-h-11 items-center justify-center rounded-xl bg-primary px-2 text-primary-foreground"
                  >
                    查看詳情
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map(({ label, values }) => (
              <tr key={label} className="border-t">
                <th scope="row" className="sticky left-0 z-10 bg-card p-3 font-medium">
                  {label}
                </th>
                {values.map((value, i) => (
                  <td key={rows[i]!.id} className="border-l p-3 align-top break-words">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
