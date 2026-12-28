import { useState } from "react";
import { getPublicListing } from "@/lib/public-listings";
import { createListingShare } from "@/lib/listing-share";
import { createListingShareImage } from "@/lib/listing-share-image";

export function ListingShare({ listingId }: { listingId: string }) {
  const [share, setShare] = useState<ReturnType<typeof createListingShare> | null>(null);
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function prepare() {
    setBusy(true);
    setShare(null);
    setImage("");
    setMessage("");
    try {
      const listing = await getPublicListing(listingId);
      if (!listing || listing.id !== listingId) throw new Error("Unavailable");
      setShare(createListingShare(listing));
      setImage(createListingShareImage(listing));
    } catch {
      setMessage("目前無法確認物件公開狀態，未產生分享文案。");
    } finally {
      setBusy(false);
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("已複製。");
    } catch {
      setMessage("無法自動複製，請長按下方文字手動複製。");
    }
  }
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">物件分享</h2>
      <p className="text-sm text-muted-foreground">
        只使用已公開的地區、價格及坪數，不含私人聯絡資訊。
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void prepare()}
        className="min-h-11 rounded-xl border px-4 text-sm font-semibold"
      >
        {busy ? "確認公開狀態中…" : "產生分享文案"}
      </button>
      {share && typeof navigator !== "undefined" && typeof navigator.share === "function" && (
        <button
          type="button"
          className="min-h-11 rounded-xl border px-4"
          onClick={() => {
            void navigator.share({ title: "ARELVONI 寓序里", url: share.url }).catch((e) => {
              if (e?.name !== "AbortError") setMessage("無法開啟分享選單，請改用複製連結。");
            });
          }}
        >
          系統分享
        </button>
      )}
      {share && (
        <div className="space-y-2">
          <label className="block text-sm">
            分享文案
            <textarea
              readOnly
              value={share.text}
              rows={6}
              className="mt-1 w-full rounded-lg border bg-background p-3 text-base"
            />
          </label>
          {image && (
            <>
              <img src={image} alt="物件分享卡與 QR Code" className="w-full max-w-sm rounded-lg" />
              <a href={image} download="arelvoni-listing.png" className="inline-block underline">
                儲存圖片分享卡
              </a>
              <p className="text-xs text-muted-foreground">iPhone 也可長按圖片儲存。</p>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 rounded-xl border px-4"
              onClick={() => void copy(share.text)}
            >
              複製文案
            </button>
            <button
              type="button"
              className="min-h-11 rounded-xl border px-4"
              onClick={() => void copy(share.url)}
            >
              複製連結
            </button>
          </div>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
