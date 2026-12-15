import { Link } from "@tanstack/react-router";
import { Home } from "lucide-react";
import { formatArea, formatLayout, formatPrice } from "@/lib/format";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import type { PublicListing } from "@/lib/public-listings";

export function PublicListingGrid({ listings }: { listings: PublicListing[] }) {
  if (!listings.length)
    return <p className="py-6 text-muted-foreground">目前沒有符合條件的公開物件。</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {listings.map((l) => (
        <article key={l.id} className="min-w-0 overflow-hidden rounded-2xl border bg-card">
          <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-muted text-muted-foreground">
            <Home className="size-10" />
            <span className="text-sm">尚無公開照片</span>
          </div>
          <div className="space-y-2 p-4">
            <p className="text-xl font-bold text-primary">
              {formatPrice(l.price_twd, l.transaction_type)}
            </p>
            <h3 className="break-words font-semibold">
              <Link to="/property/$id" params={{ id: l.id }}>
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
          </div>
        </article>
      ))}
    </div>
  );
}
