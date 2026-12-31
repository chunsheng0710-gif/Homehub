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
  listingTitle,
  onBusy,
  initialFiles,
  onConsumed,
}: {
  userId: string;
  listingId: string;
  listingTitle?: string;
  initialFiles?: File[];
  onConsumed?: () => void;
  onBusy: (value: boolean) => void;
}) {
  const client = useQueryClient();
  const key = [...privateQueryKey("listing-photos", userId), listingId];
  const identity = { listingId, expectedOwner: userId };
  const running = useRef(false);
  const mounted = useRef(false);

  const [selected, select] = useState<string[]>([]);
  const [remaining, resume] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [batch, setBatch] = useState<{ confirmed: number; total: number } | null>(null);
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
    setBatch(null);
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
  useEffect(() => {
    if (
      !busy &&
      query.isSuccess &&
      query.data.canUpload &&
      initialFiles?.length &&
      !running.current
    ) {
      start(initialFiles);
      onConsumed?.();
    }
  });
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
    start(files);
  }
  function start(files: File[]) {
    if (disabled || !files.length || running.current) return;
    if (files.length > 30 - photos.length) {
      setProgress("");
      setBatch(null);
      setError("尚可加入 " + (30 - photos.length) + " 張，請減少選取數量。");
      return;
    }
    void act(async () => {
      resume([]);
      setBatch({ confirmed: 0, total: files.length });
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
          // Server confirms these failures precede reservation. Never replay an uncertain write.
          const transient = {
            capacity: "轉檔需要更多可用記憶體",
            busy: "轉檔等候席已滿",
            queue_timeout: "等候轉檔逾時",
            decode_timeout: "圖片轉檔逾時",
          };
          let result = await uploadPhoto({ data });
          assertSessionOwner(userId, result.ownerId);
          for (const delay of [2500, 6000]) {
            if (!mounted.current) return;
            if (
              !result.problem ||
              !Object.hasOwn(transient, result.problem) ||
              result.problem === "decode_timeout"
            )
              break;
            setProgress(
              step +
                " · " +
                transient[result.problem as keyof typeof transient] +
                "，" +
                delay / 1000 +
                " 秒後重試",
            );
            await new Promise((resolve) => setTimeout(resolve, delay));
            if (!mounted.current) return;
            setProgress("正在重試 " + step);
            result = await uploadPhoto({ data });
            assertSessionOwner(userId, result.ownerId);
          }
          if (result.problem) {
            const reason = transient[result.problem as keyof typeof transient];
            if (reason) resume(files.slice(index));
            setProgress("已確認 " + uploaded + " 張");
            setError(
              "第 " +
                (index + 1) +
                " 張未寫入。" +
                (reason
                  ? reason + "，可從這張繼續，不會重傳已完成的照片。"
                  : result.problem === "accounting"
                    ? "平台暫時無法安全處理照片，請通知管理員。"
                    : "伺服器無法轉換圖片，請改用其他照片。") +
                skipped.join(" "),
            );
            return;
          }
          uploaded++;
          setBatch({ confirmed: uploaded, total: files.length });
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
  const chosen = ready.filter((photo) => selected.includes(photo.id));
  const coverSelected = chosen.length > 0 && chosen[0]?.id === ready[0]?.id;
  function removeSelected() {
    if (!chosen.length || busy || query.isFetching || ready.length !== photos.length) return;
    const warning = coverSelected ? "包含目前封面，刪除後由剩餘的第一張接替。" : "";
    if (
      !window.confirm(
        "永久刪除選取的 " + chosen.length + " 張照片？" + warning + "此操作無法復原。",
      )
    )
      return;
    void act(async () => {
      let done = 0;
      select([]);
      // Leave the cover until last and stop on the first ambiguous response.
      for (const photo of [...chosen].reverse()) {
        if (!mounted.current) return;
        setProgress("正在刪除第 " + (done + 1) + " / " + chosen.length + " 張");
        try {
          const result = await deletePhoto({ data: { ...identity, photoId: photo.id } });
          assertSessionOwner(userId, result.ownerId);
          done++;
        } catch {
          setProgress("已確認刪除 " + done + " / " + chosen.length + " 張");
          setError(
            "無法確認下一張的刪除結果，已停止。請重新整理照片後核對，已刪除的照片無法復原。",
          );
          return;
        }
      }
      setProgress("已刪除 " + done + " 張照片");
    });
  }
  return (
    <section ref={panel} className="scroll-mt-24 space-y-3 rounded-xl border p-4">
      {listingTitle && <p className="break-all font-semibold">{listingTitle}</p>}
      <h2 className="font-bold">物件照片（{photos.length}/30）</h2>
      <p className="text-sm">
        第一張為封面。請僅上傳已授權、遮蔽個資的 JPEG、PNG 或 WebP。HEIC 請先轉 JPEG。
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer py-2">照片規格、授權與 iPhone 轉檔方式</summary>
        <p className="rounded-xl bg-secondary p-3 text-sm leading-relaxed">
          請只使用自行拍攝或取得本平台刊登授權的照片、格局圖。請先遮蔽門牌、車牌和個資，並保留原始檔或授權證明。請勿從其他房產網站擷取圖片或刪除浮水印後使用。
        </p>
        <p className="text-sm">第一張為封面。僅可管理草稿及已下架物件。</p>
        <p className="text-sm">
          JPEG、PNG、WebP，每張最多 150 MB、4,000 萬像素。會移除定位資訊並壓縮至 3 MB 內。HEIC／HEIF
          請用 iPhone「檔案」長按照片，選「快速動作」→「轉換影像」→ JPEG 後再選取。
        </p>
      </details>
      {!canUpload ? (
        <p role="status">
          {query.data.gate === "listing"
            ? "請確認房仲資格與物件狀態，僅草稿和已下架物件可編輯。"
            : query.data.gate === "authorization"
              ? "平台照片服務授權失敗，請通知平台管理員。"
              : query.data.gate === "runtime"
                ? "照片處理服務尚未就緒，請稍後重試。"
                : "平台無法確認照片權限，請重新整理照片。"}{" "}
          草稿已保留。
        </p>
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
      {!!remaining.length && (
        <div className="flex gap-2 flex-wrap">
          <Button
            type="button"
            disabled={disabled || query.isFetching}
            onClick={() => start(remaining)}
          >
            繼續上傳剩餘 {remaining.length} 張
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              resume([]);
              setError("");
            }}
          >
            清除待上傳照片
          </Button>
        </div>
      )}
      {batch && (
        <div className="space-y-1 rounded-xl bg-secondary p-3">
          <div className="flex justify-between gap-2 text-sm font-semibold">
            <span>已確認上傳</span>
            <span className="tabular-nums">
              {batch.confirmed} / {batch.total} 張
            </span>
          </div>
          <progress
            aria-label="本批已確認上傳"
            value={batch.confirmed}
            max={batch.total}
            className="block h-2 w-full"
          />
        </div>
      )}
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
      {chosen.length > 0 && (
        <div className="sticky top-36 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-background p-2 shadow-sm">
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            disabled={busy || query.isFetching || ready.length !== photos.length}
            onClick={removeSelected}
          >
            刪除所選（{chosen.length}）
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => select([])}>
            取消選取
          </Button>
          {coverSelected && <p className="text-sm">包含封面</p>}
        </div>
      )}
      {ready.map((photo, index) => (
        <div key={photo.id} data-photo-index={index} className="space-y-2 rounded border p-3">
          {ready.length > 1 && (
            <label className="inline-flex gap-2 items-center min-h-11 px-2">
              <input
                type="checkbox"
                className="size-5"
                disabled={busy || ready.length !== photos.length}
                checked={selected.includes(photo.id)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  select((prev) =>
                    checked ? [...prev, photo.id] : prev.filter((id) => id !== photo.id),
                  );
                }}
              />
              選取第 {index + 1} 張
            </label>
          )}
          {ready.length > 1 && (
            <button
              type="button"
              disabled={busy || ready.length !== photos.length}
              className="min-h-11 touch-none text-sm px-3 rounded-lg bg-secondary"
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerUp={(e) => {
                const slot = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest("[data-photo-index]");
                if (!slot || !panel.current?.contains(slot)) return;
                const target = Number(slot.getAttribute("data-photo-index"));
                if (
                  target === index ||
                  !Number.isInteger(target) ||
                  target < 0 ||
                  target >= ready.length
                )
                  return;
                const ids = ready.map((p) => p.id);
                ids.splice(index, 1);
                ids.splice(target, 0, photo.id);
                void act(() => reorderPhotos({ data: { ...identity, ids } }));
              }}
              onClick={(e) => {
                if (e.detail === 0 && index > 0) {
                  const ids = ready.map((p) => p.id);
                  ids.splice(index, 1);
                  ids.splice(index - 1, 0, photo.id);
                  void act(() => reorderPhotos({ data: { ...identity, ids } }));
                }
              }}
            >
              拖曳排序 · 鍵盤按 Enter 上移
            </button>
          )}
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
            disabled={busy || index === ready.length - 1 || ready.length !== photos.length}
            onClick={() =>
              void act(() => {
                const ids = ready.map((p) => p.id);
                [ids[index], ids[index + 1]] = [ids[index + 1]!, ids[index]!];
                return reorderPhotos({ data: { ...identity, ids } });
              })
            }
          >
            向後移動
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || chosen.length > 0}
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
