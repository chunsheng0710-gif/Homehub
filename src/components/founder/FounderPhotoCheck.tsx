import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  photoIssue,
  PhotoError,
  isCleanJpeg,
  MAX_PHOTO_BYTES,
  preparePhoto,
  sourceDimensions,
} from "@/lib/listing-photo";

type Result = { width: number; height: number; before: number; after: number };

export function FounderPhotoCheck() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [stage, setStage] = useState("");
  async function check(file: File) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const output = await preparePhoto(file, undefined, setStage);
      const bytes = new Uint8Array(await output.arrayBuffer());
      const size = sourceDimensions(bytes);
      if (!size || !isCleanJpeg(bytes) || bytes.length > MAX_PHOTO_BYTES)
        throw new PhotoError("輸出驗證失敗，未儲存圖片。");
      setResult({ width: size[0], height: size[1], before: file.size, after: bytes.length });
    } catch (reason) {
      setError(photoIssue(reason));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-3" aria-label="手機照片相容性驗收">
      <h3 className="font-bold">手機照片相容性驗收</h3>
      <p className="text-sm text-muted-foreground">
        僅在這台手機處理測試照片，不上傳、不儲存、不建立物件。正式上傳狀態請見房仲後台。
      </p>
      <label className="block text-sm">
        選擇測試照片
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          disabled={busy}
          className="mt-2 block w-full min-w-0 text-sm"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void check(file);
          }}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        請使用非敏感照片。HEIC／HEIF 僅檢查格式，請先轉為 JPEG。
      </p>
      {busy && <p role="status">本機處理中 · {stage}…</p>}
      {error && (
        <p role="alert">
          照片驗收未通過。{stage} · {error}
        </p>
      )}
      {result && (
        <div role="status" className="space-y-1 rounded-lg border p-3 text-sm">
          <p className="font-semibold">本機照片驗收通過</p>
          <p>原始大小：{Math.round(result.before / 1024)} KiB</p>
          <p>處理後大小：{Math.round(result.after / 1024)} KiB</p>
          <p>
            輸出尺寸：{result.width} × {result.height}
          </p>
          <p>JPEG 結構及 EXIF／GPS 中繼資料限制：通過</p>
          <p>此結果僅代表手機前處理成功，並非正式上傳驗收。</p>
        </div>
      )}
      {(result || error) && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setResult(null);
            setError("");
          }}
        >
          清除測試結果
        </Button>
      )}
    </section>
  );
}
