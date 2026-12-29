import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useState, useRef } from "react";
import { ListingMemberActions } from "@/components/member/ListingMemberActions";
import { PublicListingPhotos } from "@/components/property/PublicListingPhotos";
import { formatArea, formatLayout, formatPrice } from "@/lib/format";
import type { PublicListing } from "@/lib/public-listings";
import type { TransactionType } from "@/types/listing";

function Card({ row, large = false }: { row: PublicListing; large?: boolean }) {
  return (
    <article className="av-listing-card home-card">
      <Link to="/property/$id" params={{ id: row.id }}>
        <div className="home-picture">
          <PublicListingPhotos
            listingId={row.id}
            title={row.title}
            cover
            poster={large ? "lead" : "card"}
          />
        </div>
        <div className="home-caption">
          <span>
            {row.city}・{row.district}
          </span>
          <strong>{formatPrice(row.price_twd, row.transaction_type)}</strong>
          <h3>{row.title}</h3>
          <p>
            {formatLayout(row.bedrooms, row.living_rooms, row.bathrooms)} ·{" "}
            {formatArea(row.area_ping)}
          </p>
          {large && <ArrowRight aria-hidden size={22} />}
        </div>
      </Link>
      <ListingMemberActions listingId={row.id} compact />
    </article>
  );
}

function Spotlight({ rows }: { rows: PublicListing[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  function move(step: number) {
    const el = track.current;
    if (!el) return;
    const next = (index + step + rows.length) % rows.length;
    el.scrollTo({
      left: next * el.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <section aria-label="焦點物件" aria-roledescription="輪播">
      <div className="home-heading">
        <h2>焦點物件</h2>
        {rows.length > 1 && (
          <div className="home-controls">
            <button aria-label="上一間" onClick={() => move(-1)}>
              <ChevronLeft size={19} />
            </button>
            <span aria-live="polite">
              {index + 1} / {rows.length}
            </span>
            <button aria-label="下一間" onClick={() => move(1)}>
              <ChevronRight size={19} />
            </button>
          </div>
        )}
      </div>
      <div
        className="home-track"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(
            Math.max(
              0,
              Math.min(rows.length - 1, Math.round(el.scrollLeft / (el.clientWidth || 1))),
            ),
          );
        }}
      >
        {rows.map((row) => (
          <Card key={row.id} row={row} large />
        ))}
      </div>
    </section>
  );
}

function Shelf({
  rows,
  mode,
  featured = false,
}: {
  rows: PublicListing[];
  mode: TransactionType;
  featured?: boolean;
}) {
  if (!rows.length) return null;
  const sale = mode === "sale";
  return (
    <section className="home-shelf">
      <div className="home-heading">
        <h2>{featured ? "精選推薦" : sale ? "最新出售物件" : "最新出租物件"}</h2>
        <Link to={sale ? "/buy" : "/rent"}>
          {sale ? "全部買屋" : "全部租屋"} <ArrowRight size={16} />
        </Link>
      </div>
      <div className={featured ? "home-pairs" : "home-strip"}>
        {rows.map((row) => (
          <Card key={row.id} row={row} />
        ))}
      </div>
    </section>
  );
}

export function HomeShowcase({
  mode,
  rows,
  otherRows,
  error,
  retry,
}: {
  mode: TransactionType;
  rows: PublicListing[] | undefined;
  otherRows: PublicListing[] | undefined;
  error: boolean;
  retry: () => void;
}) {
  const sale = mode === "sale";
  const focus = rows?.slice(0, 3) ?? [];
  return (
    <div className="home-showcase">
      <h1 className="sr-only">寓序里・{sale ? "買屋" : "租屋"}</h1>
      {rows?.length ? (
        <>
          <Spotlight key={focus.map((r) => r.id).join(",")} rows={focus} />
          <Shelf rows={rows.slice(3, 5)} mode={mode} featured />
          <Shelf rows={rows.slice(5)} mode={mode} />
        </>
      ) : (
        <div className="home-status" role="status">
          {error ? (
            <>
              <p>暫時無法取得公開物件</p>
              <button className="min-h-11 underline" onClick={retry}>
                重新載入
              </button>
            </>
          ) : rows ? (
            <p>目前沒有公開{sale ? "出售" : "出租"}物件</p>
          ) : (
            <p>正在確認公開物件…</p>
          )}
        </div>
      )}
      {otherRows && <Shelf rows={otherRows.slice(0, 4)} mode={sale ? "rent" : "sale"} />}
    </div>
  );
}
