import { useState } from "react";
import { setContact } from "@/lib/insights.functions";
import { poster } from "@/lib/agent-poster";
import { publicCard } from "@/lib/agent-pro";
import { preparePhoto, MOBILE_PHOTO_ACCEPT } from "@/lib/listing-photo";
import { supabase } from "@/integrations/supabase/client";
import { line } from "@/lib/insights";
export function ContactEditor({ cid, userId }: { cid: string; userId: string }) {
  const [image, show] = useState("");
  async function generate(file: File) {
    if (busy) return;
    lock(true);
    tell("");
    show("");
    let url = "";
    try {
      const blob = await preparePhoto(file);
      const img = new Image();
      url = URL.createObjectURL(blob);
      img.src = url;
      await img.decode();
      const r = await supabase.rpc("get_agent_pro_card", { _card: cid });
      if (r.error) throw Error();
      const current = publicCard.parse(r.data);
      if (current.cardId !== cid) throw Error();
      show(poster(current, img));
    } catch {
      tell("無法製作，請確認名片已公開、資格有效並選用 JPEG、PNG 或 WebP。");
    } finally {
      if (url) URL.revokeObjectURL(url);
      lock(false);
    }
  }
  const [handle, set] = useState(""),
    [msg, tell] = useState(""),
    [busy, lock] = useState(false);
  async function change(value: string | null) {
    if (busy) return;
    if (value !== null && !line.safeParse(value).success) {
      tell("請填 @ 開頭的官方帳號 ID，不要貼網址。");
      return;
    }
    lock(true);
    try {
      const r = await setContact({ data: { cid, handle: value, expectedOwner: userId } });
      if (r.owner !== userId) throw Error();
      tell(value ? "已公開 LINE 聯絡入口" : "已撤下 LINE 入口");
      set("");
    } catch {
      tell("未完成，請確認名片已公開且資格有效。");
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <details
        onToggle={(e) => {
          if (!e.currentTarget.open) show("");
        }}
      >
        <summary className="cursor-pointer py-3">製作形象照名片</summary>
        <p className="text-sm">
          只選本人有權使用的照片。僅在本機裁切與製圖，不上傳照片。請確認裁切後再分享。
        </p>
        <input
          type="file"
          className="max-w-full py-3"
          aria-label="選擇名片形象照"
          disabled={busy}
          accept={MOBILE_PHOTO_ACCEPT}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void generate(f);
          }}
        />
        {image && (
          <a href={image} download="ARELVONI-profile.png" className="block underline">
            <img alt="含本人形象照的 QR 名片" className="w-full max-w-xs" src={image} />
            下載形象照名片
          </a>
        )}
      </details>
      <details>
        <summary className="cursor-pointer py-3">LINE 官方帳號</summary>
        <p className="text-sm">僅限自行管理、獲准公開的商務帳號。撤下名片後需重新設定。</p>
        <input
          disabled={busy}
          className="w-full my-2 p-3 bg-background rounded-xl border"
          aria-label="LINE 官方帳號 ID"
          placeholder="@example"
          value={handle}
          maxLength={33}
          onChange={(e) => set(e.target.value)}
        />
        <button
          type="button"
          className="p-3 font-bold"
          disabled={busy}
          onClick={() => void change(handle.trim())}
        >
          同意公開此 LINE
        </button>
        <button type="button" className="p-3" disabled={busy} onClick={() => void change(null)}>
          撤下 LINE
        </button>
      </details>
      {msg && <p role="status">{msg}</p>}
    </>
  );
}
