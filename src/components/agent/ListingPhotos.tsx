import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { MOBILE_PHOTO_ACCEPT, photoIssue, preparePhoto } from "@/lib/listing-photo";
import { getPhotos, uploadPhoto, deletePhoto, reorderPhotos } from "@/lib/listing-photo.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";

export function ListingPhotos({
  userId,
  listingId,
  onBusy,
}: {
  userId: string;
  listingId: string;
  onBusy: (value: boolean) => void;
}) {
  const client = useQueryClient();
  const key = [...privateQueryKey("listing-photos", userId), listingId];
  const identity = { listingId, expectedOwner: userId };
  const running = useRef(false);
  const mounted = useRef(false);

  const [progress, setProgress] = useState("");
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const result = await getPhotos({ data: identity });
      assertSessionOwner(userId, result.ownerId);
      return result;
    },
    gcTime: 0,
    retry: false,
  });
  async function act(work: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setProgress("");
    onBusy(true);
    setBusy(true);
    setError("");
    try {
      await work();
    } catch {
      setError("照片操作失敗，請確認資格、格式及物件狀態。");
    } finally {
      try {
        await Promise.all([
          client.invalidateQueries({ queryKey: key }),
          client.invalidateQueries({ queryKey: privateQueryKey("listing-dashboard", userId) }),
        ]);
      } finally {
        running.current = false;
        onBusy(false);
        setBusy(false);
      }
    }
  }
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (query.isSuccess) panel.current?.scrollIntoView({ block: "start" });
  }, [query.isSuccess]);
  if (query.isPending) return <p>讀取照片中…</p>;
  if (query.isError)
    return (
      <p role="alert">
        無法讀取照片。
        <Button type="button" onClick={() => void query.refetch()}>
          重試
        </Button>
      </p>
    );
  const { photos, canUpload } = query.data;
  const disabled = busy || !canUpload || photos.length >= 30;
  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (disabled || !files.length || running.current) return;
    if (files.length > 30 - photos.length) {
      setProgress("");
      setError("尚可加入 " + (30 - photos.length) + " 張，請減少選取數量。");
      return;
    }
    void act(async () => {
      let uploaded = 0;
      const skipped: string[] = [];
      for (const [index, file] of files.entries()) {
        if (!mounted.current) return;
        const step = index + 1 + " / " + files.length;
        setProgress("正在壓縮 " + step);
        let blob: Blob;
        try {
          blob = await preparePhoto(file, undefined, (phase) => {
            if (mounted.current) setProgress(step + " · " + phase);
          });
        } catch (reason) {
          skipped.push("第 " + (index + 1) + " 張無法處理。" + photoIssue(reason));
          continue;
        }
        if (!mounted.current) return;
        setProgress("正在上傳 " + step);
        const data = new FormData();
        data.set("listingId", listingId);
        data.set("expectedOwner", userId);
        data.set("photo", blob, "photo.jpg");
        try {
          const result = await uploadPhoto({ data });
          assertSessionOwner(userId, result.ownerId);
          uploaded++;
        } catch {
          setProgress("已確認 " + uploaded + " 張");
          setError(
            "第 " +
              (index + 1) +
              " 張未能確認，已停止。請先重新整理照片清單，確認網路與名額後再選取缺少的照片。" +
              skipped.join(" "),
          );
          return;
        }
      }
      setProgress("已上傳 " + uploaded + " / " + files.length + " 張");
      if (skipped.length) setError(skipped.join(" "));
    });
  }
  const ready = photos.filter((p) => p.ready);
  return (
    <section ref={panel} className="scroll-mt-24 space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">物件照片（{photos.length}/30）</h2>
      <p className="rounded-xl bg-secondary p-3 text-sm leading-relaxed">
        請只使用自行拍攝或取得本平台刊登授權的照片、格局圖。請先遮蔽門牌、車牌和個資，並保留原始檔或授權證明。請勿從其他房產網站擷取圖片或刪除浮水印後使用。
      </p>
      <p className="text-sm">第一張為封面。僅可管理草稿及已下架物件。</p>
      <p className="text-sm">
        JPEG、PNG、WebP，每張最多 150 MB、4,000 萬像素。會移除定位資訊並壓縮至 3 MB 內。HEIC／HEIF
        請用 iPhone「檔案」長按照片，選「快速動作」→「轉換影像」→ JPEG 後再選取。
      </p>
      {!canUpload ? (
        <p role="status">照片上傳尚未開放或物件無法編輯。草稿可保留，請稍後重新整理。</p>
      ) : photos.length >= 30 ? (
        <p role="status">已達 30 張上限。</p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {["從相簿選取", "使用相機拍照"].map((label, i) => (
          <label
            key={label}
            className="relative inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-primary-foreground focus-within:ring-2 has-[:disabled]:opacity-50"
          >
            {label}
            <input
              type="file"
              aria-label={label}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              accept={MOBILE_PHOTO_ACCEPT}
              disabled={disabled}
              multiple={i === 0}
              capture={i === 1 ? "environment" : undefined}
              onChange={choose}
            />
          </label>
        ))}
      </div>
      {progress && <p role="status">{progress}</p>}
      <Button
        type="button"
        variant="outline"
        disabled={busy || query.isFetching}
        onClick={() => void query.refetch()}
      >
        重新整理照片
      </Button>
      {error && <p role="alert">{error}</p>}
      {ready.map((photo, index) => (
        <div key={photo.id} className="space-y-2 rounded border p-3">
          {photo.thumbnail_path && <PrivatePreview path={photo.thumbnail_path} />}
          <p>{index === 0 ? "封面" : "照片 " + (index + 1)}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const result = await supabase.storage
                  .from("listing-photos")
                  .download(photo.object_path, {}, { cache: "no-store" });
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
            type="button"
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
            type="button"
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
            type="button"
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

function PrivatePreview({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let objectUrl = "";
    async function load() {
      try {
        const { data, error } = await supabase.storage
          .from("listing-photos")
          .download(path, {}, { cache: "no-store", signal: controller.signal });
        if (
          error ||
          !data ||
          !["image/jpeg", "image/webp"].includes(data.type) ||
          data.size > 3 * 1024 * 1024
        )
          throw new Error();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(data);
        setUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, path]);
  return (
    <div>
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        onClick={() => {
          setUrl("");
          setFailed(false);
          setOpen(!open);
        }}
      >
        {open ? "收起縮圖" : "預覽縮圖"}
      </Button>
      {open &&
        (failed ? (
          <p role="alert">縮圖讀取失敗，請收起後重試。</p>
        ) : url ? (
          <img alt="物件照片預覽" src={url} className="mt-2 h-44 w-full object-contain" />
        ) : (
          <p role="status">讀取縮圖中…</p>
        ))}
    </div>
  );
}
