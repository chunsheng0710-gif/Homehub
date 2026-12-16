import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { isCleanJpeg, MAX_PHOTO_BYTES, preparePhoto, sourceDimensions } from "@/lib/listing-photo";

type Result = { width: number; height: number; before: number; after: number };

export function FounderPhotoCheck() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  async function check(file: File) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setResult(null);
    setError(false);
    try {
      const output = await preparePhoto(file);
      const bytes = new Uint8Array(await output.arrayBuffer());
      const size = sourceDimensions(bytes);
      if (!size || !isCleanJpeg(bytes) || bytes.length > MAX_PHOTO_BYTES)
        throw new Error("Invalid result");
      setResult({ width: size[0], height: size[1], before: file.size, after: bytes.length });
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-3" aria-label="手機照片相容性驗收">
      <h3 className="font-bold">手機照片相容性驗收</h3>
      <p className="text-sm text-muted-foreground">
        僅在這台手機處理測試照片，不上傳、不儲存、不建立物件。正式照片上傳仍未開放。
      </p>
      <label className="block text-sm">
        選擇測試照片
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className="mt-2 block w-full min-w-0 text-sm"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void check(file);
          }}
        />
      </label>
      <p className="text-xs text-muted-foreground">請使用非敏感照片。HEIC／RAW 尚未支援。</p>
      {busy && <p role="status">正在本機處理照片…</p>}
      {error && (
        <p role="alert">照片驗收未通過。請改用 JPEG、PNG 或 WebP，或回報此訊息。</p>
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
            setError(false);
          }}
        >
          清除測試結果
        </Button>
      )}
    </section>
  );
}
