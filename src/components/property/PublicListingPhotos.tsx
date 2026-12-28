import { useQuery } from "@tanstack/react-query";
import { Home } from "lucide-react";
import { publicFreshness, canDisplayPublicData } from "@/lib/public-cache";
import { PhotoGallery } from "./PhotoGallery";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function PublicListingPhotos({
  listingId,
  title,
  cover = false,
}: {
  listingId: string;
  title: string;
  cover?: boolean;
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
    if (cover)
      return (
        <img
          src={base + "/" + ids[0] + "/thumb"}
          alt={title}
          loading="lazy"
          decoding="async"
          onLoad={(e) => e.currentTarget.classList.add("av-loaded")}
          className="av-progressive aspect-[16/11] w-full object-cover"
        />
      );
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
    return <div aria-label="照片載入中" className="av-skeleton aspect-[5/2] rounded-xl" />;
  if (query.isError)
    return (
      <div className="av-photo-empty grid place-items-center text-sm">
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
        (cover ? "aspect-[3/1]" : "aspect-[5/2]")
      }
    >
      <Home className="size-8" /> 尚無公開照片
    </div>
  );
}
