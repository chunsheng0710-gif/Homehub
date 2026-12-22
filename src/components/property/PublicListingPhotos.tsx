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
          className="aspect-[16/11] w-full object-cover"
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
  return (
    <div
      className={
        "flex items-center justify-center gap-2 rounded-2xl bg-muted text-muted-foreground " +
        (cover ? "aspect-[16/11] flex-col" : "aspect-video")
      }
    >
      <Home className="size-8" /> 尚無公開照片
    </div>
  );
}
