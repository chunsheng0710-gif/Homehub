import { lazy, Suspense, useState } from "react";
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
          <div className="rounded-2xl bg-[#0B1B32] p-4 text-white space-y-3">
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
          <p className="text-sm text-muted-foreground">
            點選下方類別，在 Google 地圖搜尋公開範圍周邊。實際路線依起點而異。
          </p>
          <div className="flex flex-wrap gap-2">
            {amenities.map((a) => (
              <a
                key={a}
                className={link}
                href={mapSearch(origin, a)}
                rel="noreferrer"
                target="_blank"
              >
                {a}
                <ArrowUpRight size={14} />
              </a>
            ))}
          </div>
          {customRoute && <RoutePlanner key={origin} origin={origin} />}
          {extras.stops.length > 0 && (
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
              {extras.stops.map((s, i) => {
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
                      <strong>{s.name}</strong>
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
