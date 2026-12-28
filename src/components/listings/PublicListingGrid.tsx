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

export function PublicListingGrid({
  listings,
  tools = false,
}: {
  listings: PublicListing[];
  tools?: boolean;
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
            className="av-listing-card min-w-0 overflow-hidden border transition-shadow"
          >
            <PublicListingPhotos listingId={l.id} title={l.title} cover />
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
                  className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {l.title}
                </Link>
              </h3>
              <p className="break-words text-sm text-muted-foreground">
                {l.city}
                {l.district}・{l.street_label}
              </p>
              <p className="av-listing-facts text-sm">
                {formatArea(l.area_ping)}・{formatLayout(l.bedrooms, l.living_rooms, l.bathrooms)}
              </p>
              <p className="text-sm text-muted-foreground">
                {PROPERTY_TYPE_NAMES[l.property_type]}
              </p>
              {tools && (
                <div className="grid grid-cols-2 gap-2 pt-1">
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
            <div
              className={
                preview === "compare"
                  ? "grid grid-cols-2 gap-2 md:grid-cols-4"
                  : "mx-auto w-full max-w-lg"
              }
            >
              {shown.map((row) => (
                <section
                  key={row.id}
                  className="min-w-0 space-y-2 break-words rounded-2xl bg-secondary p-3"
                >
                  {preview !== "compare" && (
                    <PublicListingPhotos listingId={row.id} title={row.title} cover />
                  )}
                  <h3 className="font-semibold">{row.title}</h3>
                  <p className="text-base font-bold tabular-nums text-primary">
                    {formatPrice(row.price_twd, row.transaction_type)}
                  </p>
                  <p className="text-sm">
                    {row.city}
                    {row.district}
                  </p>
                  <dl className="space-y-2 text-sm">
                    {[
                      ["坪數", formatArea(row.area_ping)],
                      ["格局", formatLayout(row.bedrooms, row.living_rooms, row.bathrooms)],
                      ["樓層", row.floor === null ? "未提供" : row.floor + " 樓"],
                      [
                        "屋齡",
                        row.building_age_years === null ? "未提供" : row.building_age_years + " 年",
                      ],
                      ["車位", row.has_parking === null ? "未提供" : row.has_parking ? "有" : "無"],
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
                    className="flex min-h-11 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
                  >
                    查看詳情
                  </Link>
                </section>
              ))}
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
