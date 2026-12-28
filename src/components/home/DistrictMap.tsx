import { PublicListingGrid } from "@/components/listings/PublicListingGrid";
import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import sources from "@/data/boundary-sources.json";
import { districtsForCity } from "@/data/administrative-areas";
import taichung from "@/data/taichung-boundaries.json";
import { publicSearchQuery, canDisplayPublicData } from "@/lib/public-cache";
import { formatPrice } from "@/lib/format";

const maps = import.meta.glob<{ default: typeof taichung }>("../../data/area-shapes/*.json");
const layers = [
  ["sold", "歷史成交"],
  ["sale", "出售開價"],
  ["rent", "月租開價"],
] as const;
const button =
  "min-h-11 rounded-xl px-3 text-sm font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50";
type Layer = (typeof layers)[number][0];

export function DistrictMap({
  city,
  district,
  choose,
  layer,
  change,
  ready,
}: {
  city: string;
  district: string;
  choose: (name: string) => void;
  layer: Layer;
  change: (layer: Layer) => void;
  ready: boolean;
}) {
  const boundaries = useQuery({
    queryKey: ["boundaries", city],
    enabled: city !== "台中市",
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const source = sources.cities[city as keyof typeof sources.cities];
      const loader = maps["../../data/area-shapes/" + source.code + ".json"];
      if (!loader) throw new Error("區界尚未載入");
      return (await loader()).default;
    },
  });
  const shapes = city === "台中市" ? taichung : (boundaries.data ?? []);
  const names = districtsForCity(city);
  const [zoom, setZoom] = useState(1);
  const [list, setList] = useState(false);
  const [wide, setWide] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
    scale: number;
    moved: boolean;
  } | null>(null);
  const focus = shapes.find((s) => s.name === district) ?? { x: 500, y: 244 };
  const width = 1040 / zoom,
    height = 640 / zoom;
  const left = Math.min(1020 - width, Math.max(-20, focus.x - width / 2 + offset.x));
  const top = Math.min(564 - height, Math.max(-76, focus.y - height / 2 + offset.y));
  function select(name: string) {
    choose(name);
    setOffset({ x: 0, y: 0 });
  }
  function resize(value: number) {
    setZoom(value);
    setOffset({ x: 0, y: 0 });
  }
  const pinch = useRef<{ gap: number; start: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const map = (
    <div className="overflow-hidden rounded-2xl bg-sky-soft">
      <div className="flex justify-between p-2">
        <button
          type="button"
          className={button}
          disabled={zoom === 1}
          aria-label="縮小地圖"
          onClick={() => resize(zoom / 2)}
        >
          −
        </button>
        <button type="button" className={button} onClick={() => resize(1)}>
          {city.endsWith("縣") ? "全縣" : "全市"} · {zoom}×
        </button>
        <button
          type="button"
          className={button}
          disabled={zoom === 8}
          aria-label="放大地圖"
          onClick={() => resize(zoom * 2)}
        >
          ＋
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={wide}
          ref={wide ? undefined : trigger}
          onClick={() => {
            if (wide) dialog.current?.close();
            else {
              setWide(true);
              dialog.current?.showModal();
            }
          }}
        >
          {wide ? "關閉" : "全螢幕"}
        </button>
      </div>
      <svg
        role="img"
        aria-label={city + "行政區界線，已選" + district}
        className={`w-full ${wide ? "h-[calc(100dvh-12rem)]" : "h-60 sm:h-96"} ${wide || zoom > 1 ? "touch-none cursor-grab" : "touch-pan-y"}`}
        viewBox={[left, top, width, height].join(" ")}
        onTouchStart={(e) => {
          if (e.touches.length !== 2 || (!wide && zoom === 1)) return;
          const [a, b] = Array.from(e.touches);
          if (!a || !b) return;
          pinch.current = {
            gap: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
            start: zoom,
          };
          drag.current = null;
        }}
        onTouchMove={(e) => {
          if (!pinch.current || e.touches.length !== 2) return;
          const [a, b] = Array.from(e.touches);
          if (!a || !b) return;
          const ratio =
            Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.current.gap;
          setZoom(
            Math.min(8, Math.max(1, 2 ** Math.round(Math.log2(pinch.current.start * ratio)))),
          );
        }}
        onTouchEnd={() => {
          pinch.current = null;
        }}
        onTouchCancel={() => {
          pinch.current = null;
        }}
        onPointerDown={(e) => {
          const scale = e.currentTarget.getScreenCTM()?.a;
          if (!scale || !e.isPrimary) return;
          drag.current = { x: e.clientX, y: e.clientY, left, top, scale, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.isPrimary || !e.buttons || zoom === 1) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 5) return;
          d.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setOffset({
            x: d.left - dx / d.scale - focus.x + width / 2,
            y: d.top - dy / d.scale - focus.y + height / 2,
          });
        }}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved && e.isPrimary) {
            const name = (e.target as Element).getAttribute("data-district");
            if (name) select(name);
          }
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        {shapes.map((s) => (
          <path
            key={s.name}
            data-district={s.name}
            d={s.d}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1}
            className={`cursor-pointer stroke-white motion-safe:transition-colors hover:fill-sky-deep ${s.name === district ? "fill-primary" : "fill-slate-300"}`}
          >
            <title>{s.name}</title>
          </path>
        ))}
      </svg>
      <p className="px-4 pb-4 text-sm font-semibold text-primary">
        已選取 · {district} · 全螢幕可雙指縮放
      </p>
    </div>
  );
  return (
    <div className="space-y-3">
      <div
        className="grid grid-cols-3 rounded-2xl bg-secondary p-1"
        role="group"
        aria-label="行情類型"
      >
        {layers.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={button}
            disabled={!ready}
            aria-pressed={layer === key}
            onClick={() => change(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm">
          {city}
          <select
            className="ml-2 min-h-11 rounded-xl border bg-background px-3 text-base"
            aria-label="行情行政區"
            value={district}
            disabled={!ready}
            onChange={(e) => select(e.target.value)}
          >
            {names.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <button type="button" className={button} onClick={() => setList(!list)}>
          {list ? "返回地圖" : "行政區列表"}
        </button>
      </div>
      {list ? (
        <div className="grid max-h-80 grid-cols-3 gap-1 overflow-auto rounded-xl bg-secondary p-2 sm:grid-cols-5">
          {names
            .map((name) => ({ name }))
            .map((s) => (
              <button
                type="button"
                key={s.name}
                className={button}
                aria-pressed={district === s.name}
                onClick={() => {
                  select(s.name);
                  setList(false);
                }}
              >
                {s.name}
              </button>
            ))}
        </div>
      ) : (
        <>
          <dialog
            className="m-auto h-dvh max-h-dvh w-screen max-w-none bg-sky-soft p-2 text-primary backdrop:bg-primary/60"
            aria-label="全螢幕行政區地圖"
            ref={dialog}
            onClose={() => {
              setWide(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          >
            {wide && (
              <>
                <label className="flex items-center gap-2 px-3">
                  {city}
                  <select
                    className="min-h-11 rounded-lg bg-background px-3"
                    aria-label="全螢幕選區"
                    value={district}
                    onChange={(e) => select(e.target.value)}
                  >
                    {names.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
                {map}
              </>
            )}
          </dialog>
          {!wide &&
            (shapes.length ? (
              map
            ) : boundaries.isError ? (
              <div role="alert">
                無法載入區界，可使用行政區列表。
                <button type="button" className={button} onClick={() => void boundaries.refetch()}>
                  重新載入地圖
                </button>
              </div>
            ) : (
              <p role="status">正在載入區界…</p>
            ))}
        </>
      )}
      <details className="text-xs text-muted-foreground">
        <summary>區界來源與精度</summary>
        <p>
          區界由內政部國土測繪中心 TOWN_MOI_1140318 經{" "}
          <a
            href="https://github.com/plotdb/pdmaptw/tree/c2c91b305f8692972c674e45d8fe38c3c1768ac8"
            className="underline"
            rel="noreferrer"
          >
            pdmaptw
          </a>{" "}
          簡化轉製，依
          <a className="underline" href="https://data.gov.tw/license" rel="noreferrer">
            政府資料開放授權條款第 1 版
          </a>
          使用。僅供區域瀏覽，部分小島及內環省略。底色只代表選區，不代表價格。
        </p>
      </details>
      {layer !== "sold" && <Offers city={city} district={district} mode={layer} />}
    </div>
  );
}

function Offers({
  city,
  district,
  mode,
}: {
  city: string;
  district: string;
  mode: "sale" | "rent";
}) {
  const search = { city, district };
  const query = useQuery(publicSearchQuery(search, mode));
  const label = mode === "sale" ? "出售總價" : "每月租金";
  if (query.isError)
    return (
      <p role="alert">
        暫時無法取得本站開價。
        <button type="button" className={button} onClick={() => void query.refetch()}>
          重試
        </button>
      </p>
    );
  if (!canDisplayPublicData(query) || !query.data) return <p role="status">正在確認公開刊登…</p>;
  const prices = [
    ...new Map(
      query.data.listings
        .filter(
          (l) =>
            l.transaction_type === mode &&
            l.district === district &&
            l.city?.replace(/^臺/, "台") === city &&
            l.id,
        )
        .map((l) => [l.id, l.price_twd] as const),
    ).values(),
  ].filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  return (
    <div className="space-y-2 rounded-2xl bg-secondary p-4" aria-live="polite">
      <h3 className="font-semibold">
        {district} · 本站{label}
      </h3>
      {prices.length ? (
        <>
          <p className="text-xl font-semibold text-primary">
            {formatPrice(Math.min(...prices), mode)} 至 {formatPrice(Math.max(...prices), mode)}
          </p>
          <p className="text-sm">
            最新刊登中有 {prices.length} 件有效開價（最多 20 件），非成交行情。依目前公開狀態更新。
          </p>
        </>
      ) : (
        <p>目前沒有可顯示的有效開價。</p>
      )}
      {prices.length > 0 && (
        <details>
          <summary className="cursor-pointer py-3 font-semibold">瀏覽區內刊登</summary>
          <PublicListingGrid
            tools
            listings={query.data.listings.filter(
              (l) =>
                l.city?.replace(/^臺/, "台") === city &&
                l.district === district &&
                l.transaction_type === mode &&
                typeof l.price_twd === "number" &&
                l.price_twd > 0,
            )}
          />
        </details>
      )}
      <Link
        to={mode === "sale" ? "/buy" : "/rent"}
        search={search}
        className="inline-flex min-h-11 items-center font-semibold underline"
      >
        查看{district}
        {mode === "sale" ? "出售" : "出租"}物件
      </Link>
    </div>
  );
}
