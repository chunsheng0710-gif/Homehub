import { mapFrame, embedKey } from "@/lib/embed-map";
import { lazy, Suspense, useState } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Footprints, Car, MapPinned, ArrowUpRight } from "lucide-react";
import { amenities, publicOrigin, mapSearch, routeLink, type Extras } from "@/lib/listing-area";
import { normalizeCity, normalizeDistrict } from "@/lib/location";
const Canvas = lazy(() => import("./AreaCanvas"));
const link =
  "inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-secondary px-3 text-sm font-medium hover:underline";
export function ListingArea({
  city,
  district,
  street,
  extras,
  customRoute = false,
}: {
  city: string;
  district: string;
  street: string;
  extras: Extras;
  customRoute?: boolean;
}) {
  const c = normalizeCity(city),
    d = normalizeDistrict(district);
  const origin = publicOrigin(c, d, street);
  const [show, toggle] = useState(false);
  const [mode, travel] = useState<"walking" | "driving">("walking");
  const [kind, filter] = useState<(typeof amenities)[number] | "">("");
  const [satellite, layer] = useState(false);
  const [consent, allow] = useState(false);
  const [expanded, expand] = useState(false);
  const frame = mapFrame(embedKey, origin, satellite, kind);
  const stops = extras.stops.filter((s) => !kind || s.kind === kind);
  const walking = mode === "walking";
  const info = [
    ...extras.tags,
    extras.aspect && "主要採光面朝" + extras.aspect,
    extras.fee && "管理費每月 " + Number(extras.fee).toLocaleString("zh-TW") + " 元",
  ].filter(Boolean);
  return (
    <section aria-label="位置與生活機能" className="min-w-0 space-y-3 sm:col-span-2">
      {info.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {info.map((t) => (
            <span className="rounded-full bg-secondary px-3 py-2 text-sm" key={t}>
              {t}
            </span>
          ))}
        </div>
      )}
      <h3 className="flex items-center gap-2 font-semibold">
        <MapPinned className="size-5" />
        位置與生活機能
      </h3>
      {!origin ? (
        <p className="text-sm">請先選擇縣市與行政區。</p>
      ) : (
        <>
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(15rem,3fr)]">
            <div className="min-w-0 rounded-2xl bg-[#0B1B32] p-3 text-white space-y-3">
              <p className="text-xs leading-5">
                開啟 Google 地圖會向 Google 傳送公開區域、查詢條件及連線資訊。定位為
                {origin === "台灣" + c + d ? "行政區" : "路段"}概略範圍。
              </p>
              {frame ? (
                <>
                  <button
                    type="button"
                    className={link + " text-foreground"}
                    aria-expanded={consent}
                    onClick={() => {
                      allow(!consent);
                      if (consent) expand(false);
                    }}
                  >
                    {consent ? "關閉 Google 地圖" : "同意並載入 Google 地圖"}
                  </button>
                  {consent && (
                    <>
                      <Dialog open={expanded} onOpenChange={expand}>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={link + " text-foreground"}
                            onClick={() => layer(!satellite)}
                            aria-pressed={satellite}
                          >
                            {satellite ? "切換一般地圖" : "切換衛星地圖"}
                          </button>
                          <DialogTrigger asChild>
                            <button type="button" className={link + " text-foreground"}>
                              全螢幕 Google 地圖
                            </button>
                          </DialogTrigger>
                        </div>
                        {!expanded && (
                          <iframe
                            title="Google 地圖 · 概略位置"
                            className="h-[60svh] min-h-80 w-full rounded-xl border-0 lg:h-[32rem]"
                            loading="lazy"
                            allowFullScreen
                            referrerPolicy="strict-origin"
                            src={frame}
                          />
                        )}
                        <DialogContent className="flex h-[100dvh] max-w-none flex-col gap-2 rounded-none border-0 p-3 sm:rounded-none">
                          <DialogTitle className="pr-10">全螢幕 Google 地圖</DialogTitle>
                          <DialogDescription>概略公開區域 · 非精確門牌</DialogDescription>
                          <div className="flex flex-wrap gap-2">
                            <button
                              className={link}
                              type="button"
                              aria-pressed={satellite}
                              onClick={() => layer(!satellite)}
                            >
                              {satellite ? "切換一般地圖" : "切換衛星地圖"}
                            </button>
                            <DialogClose asChild>
                              <button type="button" className={link}>
                                返回物件
                              </button>
                            </DialogClose>
                            <a
                              className={link}
                              href={mapSearch(origin, kind || undefined)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              外開 Google 地圖 <ArrowUpRight size={14} />
                            </a>
                          </div>
                          {expanded && (
                            <iframe
                              title="Google 地圖 · 全螢幕概略位置"
                              className="min-h-0 w-full flex-1 rounded-xl border-0"
                              allowFullScreen
                              referrerPolicy="strict-origin"
                              src={frame}
                            />
                          )}
                        </DialogContent>
                      </Dialog>
                      <p className="text-xs">
                        可直接拖曳、縮放與全螢幕查看。若無法載入，請使用下方外開地圖。
                      </p>
                    </>
                  )}
                </>
              ) : (
                <p className="text-sm font-semibold">
                  目前站內提供行政區界；街道與衛星影像可外開 Google 地圖。
                </p>
              )}
              <p className="text-xs tracking-widest text-[#87CEFA]">公開範圍 · 非精確門牌</p>
              <p className="text-lg font-semibold">{origin.slice(2)}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-expanded={show}
                  className="min-h-11 rounded-xl bg-[#87CEFA] px-3 text-sm font-bold text-[#0B1B32]"
                  onClick={() => toggle(!show)}
                >
                  {show ? "收合區域地圖" : "展開區域地圖"}
                </button>
                <a
                  className="inline-flex min-h-11 items-center gap-1 px-2 text-sm"
                  href={mapSearch(origin)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Google 街道地圖 <ArrowUpRight size={16} />
                </a>
              </div>
              {show && (
                <Suspense fallback={<p role="status">載入區界…</p>}>
                  <Canvas key={c + d} city={c} district={d} />
                </Suspense>
              )}
            </div>
            <div className="min-w-0 space-y-3">
              <label className="grid gap-2 text-sm font-semibold">
                附近機能分類
                <select
                  className="min-h-12 w-full rounded-xl border bg-background px-3 text-base"
                  aria-label="附近機能分類"
                  value={kind}
                  onChange={(e) => filter(amenities.find((k) => k === e.target.value) ?? "")}
                >
                  <option value="">全部機能</option>
                  {amenities.map((a) => (
                    <option value={a} key={a}>
                      {a === "超商" ? "便利商店" : a === "公園" ? "公園綠地" : a}
                    </option>
                  ))}
                </select>
              </label>
              <a
                className={link + " w-full"}
                href={mapSearch(origin, kind || "超商")}
                target="_blank"
                rel="noreferrer"
              >
                搜尋附近{kind || "便利商店"} <ArrowUpRight size={14} />
              </a>
              {!stops.length && (
                <p className="text-sm text-muted-foreground">
                  尚無符合的地標資料。可切換分類外開搜尋，距離與時間請依實際起點查詢。
                </p>
              )}
              {stops.length > 0 && (
                <>
                  <div className="flex gap-2">
                    {(["walking", "driving"] as const).map((m) => (
                      <button
                        type="button"
                        key={m}
                        className={
                          link + " aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                        }
                        aria-pressed={mode === m}
                        onClick={() => travel(m)}
                      >
                        {m === "walking" ? (
                          <>
                            <Footprints size={18} />
                            步行
                          </>
                        ) : (
                          <>
                            <Car size={18} />
                            開車
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    距離由刊登者提供，非即時導航。查路線時請核對起點與目的地。
                  </p>
                  {stops.map((s, i) => {
                    const distance = walking ? s.walk : s.drive;
                    const href = routeLink(origin, s.name, mode);
                    return (
                      <div
                        className="flex items-center justify-between gap-3 border-t py-2 text-sm"
                        key={i}
                      >
                        <div className="min-w-0 break-all">
                          <p className="text-muted-foreground">
                            {s.kind} ·{" "}
                            {distance
                              ? "約 " + Number(distance).toLocaleString("zh-TW") + " 公尺"
                              : "距離未提供"}
                          </p>
                          <a
                            className="font-semibold underline"
                            target="_blank"
                            rel="noreferrer"
                            href={mapSearch("台灣" + c + d + " " + s.name)}
                          >
                            {s.name}
                          </a>
                        </div>
                        {href && (
                          <a
                            className={link + " shrink-0"}
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                          >
                            查路線
                            <ArrowUpRight size={14} />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
          {customRoute && <RoutePlanner key={origin} origin={origin} />}
        </>
      )}
    </section>
  );
}

function RoutePlanner({ origin }: { origin: string }) {
  const [dest, edit] = useState("");
  const walk = routeLink(origin, dest, "walking");
  const drive = routeLink(origin, dest, "driving");
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer py-2 font-medium">自訂目的地 · 查步行或開車距離</summary>
      <label className="grid gap-2 text-sm">
        公開地標名稱
        <input
          className="w-full min-w-0 rounded-lg border bg-background p-3 text-base"
          value={dest}
          autoComplete="off"
          maxLength={40}
          onChange={(e) => edit(e.target.value)}
          placeholder="例如：臺中車站"
        />
      </label>
      <p className="my-2 text-xs leading-relaxed text-muted-foreground">
        僅供查詢，不會儲存。點選路線後，Google 地圖會收到公開起點及你輸入的地標，請核對地點。
      </p>
      {walk && drive ? (
        <div className="flex flex-wrap gap-2">
          <a className={link} href={walk} rel="noreferrer" target="_blank">
            <Footprints size={16} />
            步行路線
          </a>
          <a className={link} href={drive} rel="noreferrer" target="_blank">
            <Car size={16} />
            開車路線
          </a>
        </div>
      ) : (
        dest && (
          <p role="status" className="text-sm">
            請填 2 至 40 字的地標名稱，不含門牌、聯絡資訊或網址。
          </p>
        )
      )}
    </details>
  );
}
