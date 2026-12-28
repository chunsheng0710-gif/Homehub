import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { MOBILE_PHOTO_ACCEPT, preparePhoto } from "@/lib/listing-photo";
import {
  getPhotos,
  uploadPhoto,
  deletePhoto,
  reorderPhotos,
  convertListingHeif,
} from "@/lib/listing-photo.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";

export function ListingPhotos({ userId, listingId }: { userId: string; listingId: string }) {
  const client = useQueryClient();
  const key = [...privateQueryKey("listing-photos", userId), listingId];
  const identity = { listingId, expectedOwner: userId };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const result = await getPhotos({ data: identity });
      assertSessionOwner(userId, result.ownerId);
      return result.photos;
    },
    gcTime: 0,
    retry: false,
  });
  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch {
      setError("照片操作失敗，請確認資格、格式及物件狀態。");
    } finally {
      await client.invalidateQueries({ queryKey: key });
      setBusy(false);
    }
  }
  if (query.isPending) return <p>讀取照片中…</p>;
  if (query.isError) return <p role="alert">無法讀取照片。</p>;
  const photos = query.data;
  const ready = photos.filter((p) => p.ready);
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">物件照片（{photos.length}/30）</h2>
      <p className="rounded-xl bg-secondary p-3 text-sm leading-relaxed">
        請只使用自行拍攝或取得本平台刊登授權的照片、格局圖。請先遮蔽門牌、車牌和個資，並保留原始檔或授權證明。請勿從其他房產網站擷取圖片或刪除浮水印後使用。
      </p>
      <p className="text-sm">第一張為封面。僅可管理草稿及已下架物件。</p>
      <label className="block">
        照片上傳暫停：等待伺服器解碼安全驗收
        <input
          type="file"
          accept={MOBILE_PHOTO_ACCEPT}
          disabled={true}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void act(async () => {
              const blob = await preparePhoto(file, async (source) => {
                const request = new FormData();
                request.set("listingId", listingId);
                request.set("expectedOwner", userId);
                request.set("photo", source, "source.heic");
                const result = await convertListingHeif({ data: request });
                assertSessionOwner(userId, result.ownerId);
                const bytes = Uint8Array.from(atob(result.jpeg), (char) => char.charCodeAt(0));
                return new Blob([bytes], { type: "image/jpeg" });
              });
              const data = new FormData();
              data.set("listingId", listingId);
              data.set("expectedOwner", userId);
              data.set("photo", blob, "photo.jpg");
              await uploadPhoto({ data });
            });
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {ready.map((photo, index) => (
        <div key={photo.id} className="space-y-2 rounded border p-3">
          <p>{index === 0 ? "封面" : "照片 " + (index + 1)}</p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const result = await supabase.storage
                  .from("listing-photos")
                  .download(photo.object_path);
                if (result.error) throw result.error;
                const url = URL.createObjectURL(result.data);
                const link = document.createElement("a");
                link.href = url;
                link.download = photo.mime_type === "image/webp" ? "photo.webp" : "photo.jpg";
                link.click();
                URL.revokeObjectURL(url);
              })
            }
          >
            下載最佳化照片
          </Button>
          <Button
            disabled={busy || index === 0 || ready.length !== photos.length}
            onClick={() =>
              void act(() =>
                reorderPhotos({
                  data: {
                    ...identity,
                    ids: [photo.id, ...ready.filter((p) => p.id !== photo.id).map((p) => p.id)],
                  },
                }),
              )
            }
          >
            設為封面
          </Button>
          <Button
            disabled={busy || index === 0 || ready.length !== photos.length}
            onClick={() =>
              void act(() => {
                const ids = ready.map((p) => p.id);
                [ids[index - 1], ids[index]] = [ids[index]!, ids[index - 1]!];
                return reorderPhotos({ data: { ...identity, ids } });
              })
            }
          >
            向前移動
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (window.confirm("確定刪除這張照片？"))
                void act(() => deletePhoto({ data: { ...identity, photoId: photo.id } }));
            }}
          >
            刪除
          </Button>
        </div>
      ))}
      {photos.length !== ready.length && <p>部分照片處理中，暫時不能排序。</p>}
    </section>
  );
}
