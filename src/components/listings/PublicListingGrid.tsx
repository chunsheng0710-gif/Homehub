import { Link } from "@tanstack/react-router";
import { PublicListingPhotos } from "@/components/property/PublicListingPhotos";
import { formatArea, formatLayout, formatPrice } from "@/lib/format";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import type { PublicListing } from "@/lib/public-listings";

export function PublicListingGrid({ listings }: { listings: PublicListing[] }) {
  if (!listings.length)
    return <p className="py-6 text-muted-foreground">目前沒有符合條件的公開物件。</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {listings.map((l) => (
        <article
          key={l.id}
          className="min-w-0 overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-card"
        >
          <PublicListingPhotos listingId={l.id} title={l.title} cover />
          <div className="space-y-2.5 p-4">
            <p className="text-2xl font-semibold tracking-tight tabular-nums text-primary">
              {formatPrice(l.price_twd, l.transaction_type)}
            </p>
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
            <p className="text-sm">
              {formatArea(l.area_ping)}・{formatLayout(l.bedrooms, l.living_rooms, l.bathrooms)}
            </p>
            <p className="text-sm text-muted-foreground">{PROPERTY_TYPE_NAMES[l.property_type]}</p>
            <p className="break-words text-sm">經紀業：{l.brokerage_name}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
