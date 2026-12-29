import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Home } from "lucide-react";
import { publicFreshness, canDisplayPublicData } from "@/lib/public-cache";
import { PhotoGallery } from "./PhotoGallery";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function PublicListingPhotos({
  listingId,
  title,
  cover = false,
  poster,
}: {
  listingId: string;
  title: string;
  cover?: boolean;
  poster?: "lead" | "card";
}) {
  const base = "/api/listing-photos/" + listingId;
  const query = useQuery({
    ...publicFreshness,
    enabled: uuid.test(listingId),
    queryKey: ["public-listings", "photos", listingId],
    queryFn: async () => {
      const response = await fetch(base, { cache: "no-store" });
      if (!response.ok) throw new Error("Photo unavailable");
      const result: { ids?: unknown } = await response.json();
      if (
        !Array.isArray(result.ids) ||
        result.ids.length > 30 ||
        !result.ids.every((id) => typeof id === "string" && uuid.test(id))
      )
        throw new Error("Invalid photo response");
      return result.ids as string[];
    },
  });
  const ids = canDisplayPublicData(query) ? query.data : undefined;
  if (ids?.length) {
    if (poster)
      return (
        <Slide
          key={ids[0]}
          src={base + "/" + ids[0] + (poster === "lead" ? "/main" : "/thumb")}
          alt={title}
          poster={poster}
        />
      );
    if (cover) return <Cover key={ids.join(",")} ids={ids} base={base} title={title} />;
    return (
      <PhotoGallery
        key={ids.join(",")}
        images={ids.map((id) => base + "/" + id + "/main")}
        title={title}
        sample={false}
      />
    );
  }
  if (query.isPending && uuid.test(listingId))
    return (
      <div
        aria-label="照片載入中"
        className={cover ? "av-skeleton av-cover" : "av-skeleton aspect-[5/2] rounded-xl"}
      />
    );
  if (query.isError && poster)
    return <div className="av-photo-empty grid h-full place-items-center">照片暫時無法顯示</div>;
  if (query.isError)
    return (
      <div
        className={
          "av-photo-empty grid place-items-center text-sm " + (cover ? "av-cover" : "aspect-[5/2]")
        }
      >
        暫時無法載入照片
        <button type="button" className="min-h-11 underline" onClick={() => void query.refetch()}>
          重試照片
        </button>
      </div>
    );
  return (
    <div
      className={
        "av-photo-empty flex items-center justify-center gap-2 rounded-xl text-muted-foreground " +
        (cover ? "av-cover" : "aspect-[5/2]")
      }
    >
      <Home className="size-8" /> 尚無公開照片
    </div>
  );
}

function Cover({ ids, base, title }: { ids: string[]; base: string; title: string }) {
  const [index, setIndex] = useState(0);
  return (
    <div className="av-cover relative">
      <div
        className="flex h-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        tabIndex={0}
        aria-label={title + " 相簿"}
        onScroll={(e) => {
          const node = e.currentTarget;
          setIndex(
            Math.min(
              ids.length - 1,
              Math.max(0, Math.round(node.scrollLeft / (node.clientWidth || 1))),
            ),
          );
        }}
      >
        {ids.map((id, i) => (
          <div key={id} className="h-full w-full shrink-0 snap-center">
            {Math.abs(index - i) <= 1 && (
              <Slide src={base + "/" + id + "/thumb"} alt={title + " 圖片 " + (i + 1)} />
            )}
          </div>
        ))}
      </div>
      <span className="pointer-events-none absolute bottom-2 right-3 rounded-full bg-black/70 px-3 py-1 text-xs text-white">
        {index + 1} / {ids.length}
      </span>
    </div>
  );
}
function Slide({ src, alt, poster }: { src: string; alt: string; poster?: "lead" | "card" }) {
  const [error, fail] = useState(false);
  return error && poster ? (
    <div className="av-photo-empty grid h-full place-items-center">照片暫時無法顯示</div>
  ) : error ? (
    <button className="h-full w-full bg-secondary" onClick={() => fail(false)}>
      重新載入照片
    </button>
  ) : (
    <img
      src={src}
      alt={alt}
      loading={poster === "lead" ? "eager" : "lazy"}
      decoding="async"
      onError={() => fail(true)}
      onLoad={(e) => e.currentTarget.classList.add("av-loaded")}
      className="av-progressive size-full object-cover"
    />
  );
}
