import { getPublicListing } from "@/lib/public-listings";
import { adLines } from "@/lib/ad-credit";
import { useEffect, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { runMatch } from "@/lib/buyer-match.functions";
import { coverId, poster, themes, sizes } from "@/lib/studio";

export function Studio({ userId, lid }: { userId: string; lid: string }) {
  const [open, toggle] = useState(false);
  const [theme, choose] = useState<keyof typeof themes>("深海軍藍");
  const [format, resize] = useState<keyof typeof sizes>("IG · Threads");
  const [photo, include] = useState(false);
  const [consent, allow] = useState(false);
  const [preview, set] = useState<{ url: string; version: string }>();
  const [busy, wait] = useState(false);
  const [error, say] = useState("");
  const lock = useRef(false);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  useEffect(() => {
    function clear() {
      if (document.hidden) set(undefined);
    }
    document.addEventListener("visibilitychange", clear);
    return () => document.removeEventListener("visibilitychange", clear);
  }, []);
  function reset() {
    say("");
    set(undefined);
  }
  async function generate(download: boolean) {
    if (lock.current || !consent) return;
    lock.current = true;
    wait(true);
    say("");
    try {
      const info = await runMatch({
        data: { expectedOwner: userId, action: { op: "studio", lid } },
      });
      if (info.kind !== "studio") throw Error("Unavailable");
      const listing = await getPublicListing(lid);
      if (!listing || !adLines(listing.ad_credit) || listing.updated_at !== info.home.updated_at) {
        set(undefined);
        say("請先補正經紀業與人員證照署名，並核對公開版本。");
        return;
      }
      const id = photo ? await coverId(lid) : null;
      const version = JSON.stringify([info.home, listing.ad_credit, id, format, theme]);
      if (download) {
        if (!preview || version !== preview.version) {
          set(undefined);
          say("內容已更新，請重新製作。");
          return;
        }
        const link = document.createElement("a");
        link.href = preview.url;
        link.download = "ARELVONI-" + lid + "-" + sizes[format].join("x") + ".png";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        const blob = await poster(
          { ...info.home, ad_credit: listing.ad_credit },
          null,
          theme,
          format,
          id,
        );
        if (!document.hidden) set({ url: URL.createObjectURL(blob), version });
      }
    } catch {
      set(undefined);
      say(
        photo
          ? "請確認物件仍公開且有可用封面，或取消使用封面再試。"
          : "無法製作，請確認網路、房仲資格與物件上架狀態。",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return (
    <section className="py-2">
      <button
        disabled={busy}
        className="w-full min-h-11 text-left font-semibold flex items-center justify-between"
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          reset();
          allow(false);
          include(false);
        }}
      >
        Studio · 行銷工作室<span aria-hidden>{open ? "−" : "＋"}</span>
      </button>
      {open && (
        <div className="space-y-4 pb-4 text-sm">
          <fieldset className="space-y-3" disabled={busy}>
            <label className="block">
              海報風格
              <select
                className="mt-1 block w-full rounded-xl bg-background p-3 text-base"
                value={theme}
                onChange={(e) => {
                  choose(e.target.value as keyof typeof themes);
                  reset();
                }}
              >
                {Object.keys(themes).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="block">
              輸出尺寸
              <select
                className="mt-1 block w-full rounded-xl bg-background p-3 text-base"
                value={format}
                onChange={(e) => {
                  resize(e.target.value as keyof typeof sizes);
                  reset();
                }}
              >
                {Object.entries(sizes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {k} · {v.join(" × ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex gap-2 py-2">
              <input
                className="size-5 shrink-0"
                type="checkbox"
                checked={photo}
                onChange={(e) => {
                  include(e.target.checked);
                  allow(false);
                  reset();
                }}
              />
              使用公開封面照片（自動置中裁切）
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                className="size-5 shrink-0"
                checked={consent}
                onChange={(e) => {
                  allow(e.target.checked);
                  reset();
                }}
              />
              我已取得所選素材的行銷授權，並會核對價格、照片及廣告必要揭露事項。海報只帶入查核通過的經紀業及人員署名。
            </label>
            <Button className="w-full min-h-11" disabled={!consent} onClick={() => generate(false)}>
              製作預覽
            </Button>
          </fieldset>
          {preview && (
            <>
              <img
                alt="行銷海報預覽"
                className="mx-auto max-h-[55svh] rounded-xl shadow-md"
                src={preview.url}
              />
              <Button className="w-full min-h-11" disabled={busy} onClick={() => generate(true)}>
                下載 PNG 海報
              </Button>
            </>
          )}
          <p role="status">{busy ? "正在核對公開資料…" : error}</p>
        </div>
      )}
    </section>
  );
}
