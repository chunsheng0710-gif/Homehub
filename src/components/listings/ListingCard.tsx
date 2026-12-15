import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Heart, BedDouble, Ruler, MapPin } from "lucide-react";
import type { Listing } from "@/types/listing";
import { formatArea, formatLayout, formatPrice } from "@/lib/format";
import { locationLabel } from "@/lib/listings";
import { PROPERTY_TYPE_NAMES } from "@/data/districts";
import { SampleBadge } from "./SampleBadge";

export function ListingCard({
  listing,
  priority = false,
}: {
  listing: Listing;
  priority?: boolean;
}) {
  const [notice, setNotice] = useState(false);
  const isRent = listing.transactionType === "rent";
  return (
    <article className="group relative overflow-hidden rounded-2xl border border-border bg-card shadow-card transition-shadow hover:shadow-elevated">
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        <img
          src={listing.images[0]}
          alt={`${listing.title}（範例照片）`}
          width={800}
          height={600}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute left-3 top-3 flex gap-1.5">
          <SampleBadge />
          <span className="rounded-full bg-primary/90 px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">
            {isRent ? "出租" : "出售"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setNotice((v) => !v)}
          aria-label="收藏（示範功能，尚未開放）"
          className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-full bg-background/90 text-primary shadow-sm"
        >
          <Heart className="size-4" />
        </button>
        {notice && (
          <p
            role="status"
            className="absolute right-3 top-14 z-10 rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow"
          >
            收藏功能尚未開放
          </p>
        )}
      </div>
      <div className="space-y-2 p-4">
        <p className="text-2xl font-bold tracking-tight text-primary tabular-nums">
          {formatPrice(listing.price, listing.transactionType)}
        </p>
        <h3 className="truncate text-[15px] font-semibold text-foreground">
          <Link
            to="/property/$id"
            params={{ id: listing.id }}
            className="after:absolute after:inset-0 after:content-['']"
          >
            {listing.title}
          </Link>
        </h3>
        <p className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="size-3.5 shrink-0" />
          <span className="truncate">{locationLabel(listing)}</span>
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-sm text-foreground/80">
          <span className="flex items-center gap-1">
            <Ruler className="size-3.5" />
            {formatArea(listing.areaPing)}
          </span>
          <span className="flex items-center gap-1">
            <BedDouble className="size-3.5" />
            {formatLayout(listing.bedrooms, listing.livingRooms, listing.bathrooms)}
          </span>
          <span className="text-muted-foreground">{PROPERTY_TYPE_NAMES[listing.propertyType]}</span>
        </div>
      </div>
    </article>
  );
}
