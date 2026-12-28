import { Link } from "@tanstack/react-router";
import { SearchX } from "lucide-react";
import { PublicListingPhotos } from "@/components/property/PublicListingPhotos";
import { formatArea, formatLayout, formatPrice } from "@/lib/format";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import type { PublicListing } from "@/lib/public-listings";

export function PublicListingGrid({ listings }: { listings: PublicListing[] }) {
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
            <p className="text-sm text-muted-foreground">{PROPERTY_TYPE_NAMES[l.property_type]}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
