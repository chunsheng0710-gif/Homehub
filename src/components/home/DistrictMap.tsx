import { useState, useRef, useEffect } from "react";
import { Maximize, Minimize, Minus, Plus, LocateFixed } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import sources from "@/data/boundary-sources.json";
import { districtsForCity } from "@/data/administrative-areas";
import taichung from "@/data/taichung-boundaries.json";

const maps = import.meta.glob<{ default: typeof taichung }>("../../data/area-shapes/*.json");

type Camera = { x: number; y: number; zoom: number };
const clamp = (n: number, l: number, h: number) => Math.max(l, Math.min(h, n));
export function DistrictMap({
  city,
  district,
  choose,
  view,
  update,
  price,
  prices,
  period,
  kinds,
  kind,
  setKind,
  open,
  local = false,
}: {
  city: string;
  district: string;
  choose: (name: string) => void;
  view: Camera;
  update: (change: Partial<Camera>) => void;
  price: string;
  prices: Record<string, number>;
  period: string;
  kinds: string[];
  kind: string;
  setKind: (k: string) => void;
  open: () => void;
  local?: boolean;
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

  const [wide, setWide] = useState(false);
  const [{ w, h }, size] = useState({ w: 390, h: 440 });
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
    scale: number;
    moved: boolean;
  } | null>(null);
  const pinch = useRef<{ gap: number; start: number } | null>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const observer = new ResizeObserver(([r]) => {
      if (r && r.contentRect.width && r.contentRect.height)
        size({ w: r.contentRect.width, h: r.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [wide, shapes.length]);
  const focus = shapes.find((s) => s.name === district) ?? { x: 500, y: 244 };
  const { zoom } = view;
  const scale = zoom === 0 ? Math.min(w / 1040, h / 640) : Math.min(w / 256, h / 205) * zoom;
  const width = w / scale,
    height = h / scale;
  const left = (zoom ? clamp(focus.x + view.x, 0, 1000) : 500) - width / 2;
  const top = (zoom ? clamp(focus.y + view.y, 0, 520) : 244) - height / 2;
  const labels: { x: number; y: number; name: string }[] = [];
  const px = (n: number) => (n - left) * scale,
    py = (n: number) => (n - top) * scale;
  for (const s of shapes) {
    const x = px(s.x),
      y = py(s.y);
    if (
      s.name === district ||
      x < 37 ||
      x > w - 37 ||
      y < (kind ? 63 : 20) ||
      y > h - 32 ||
      (x < 120 && y > h - 79) ||
      (x > w - 78 && y > h - 224)
    )
      continue;
    if (Math.abs(x - px(focus.x)) < 100 && Math.abs(y - py(focus.y)) < 60) continue;
    if (!labels.some((l) => Math.abs(l.x - x) < 76 && Math.abs(l.y - y) < 51))
      labels.push({ x, y, name: s.name });
  }
  function resize(next: number) {
    update({ zoom: clamp(next, 0, 8), x: 0, y: 0 });
  }
  const map = (
    <div className="at-canvas" ref={canvas}>
      <svg
        role="img"
        aria-label={city + "行政區界線，已選" + district}
        viewBox={[left, top, width, height].join(" ")}
        onTouchStart={(e) => {
          if (e.touches.length !== 2) return;
          const [a, b] = Array.from(e.touches);
          if (!a || !b) return;
          pinch.current = {
            gap: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
            start: zoom || 0.5,
          };
          drag.current = null;
        }}
        onTouchMove={(e) => {
          if (!pinch.current || e.touches.length !== 2) return;
          const [a, b] = Array.from(e.touches);
          if (!a || !b) return;
          const ratio =
            Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.current.gap;
          update({ zoom: clamp(pinch.current.start * ratio, 0.5, 8) });
        }}
        onTouchEnd={() => {
          pinch.current = null;
        }}
        onTouchCancel={() => {
          pinch.current = null;
        }}
        onPointerDown={(e) => {
          const scale = e.currentTarget.getScreenCTM()?.a;
          if (!scale || !e.isPrimary || pinch.current) return;
          drag.current = { x: e.clientX, y: e.clientY, left, top, scale, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.isPrimary || !e.buttons || zoom === 0) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 5) return;
          d.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          update({
            x: d.left - dx / d.scale - focus.x + width / 2,
            y: d.top - dy / d.scale - focus.y + height / 2,
          });
        }}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved && e.isPrimary) {
            // Labels pass pointer events through so pinch and pan work over text.
            // A tap must select the labelled district even at a shared border.
            const label = Array.from(
              canvas.current?.querySelectorAll("[data-map-label]") ?? [],
            ).find((el) => {
              const box = el.getBoundingClientRect();
              return (
                e.clientX >= box.left &&
                e.clientX <= box.right &&
                e.clientY >= box.top &&
                e.clientY <= box.bottom
              );
            });
            const name =
              label?.getAttribute("data-map-label") ??
              (e.target as Element).getAttribute("data-district");
            if (name && !local) {
              choose(name);
              if (!zoom) resize(1);
            }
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
            data-band={
              prices[s.name] === undefined
                ? undefined
                : Math.min(3, Math.floor(prices[s.name]! / 200000))
            }
            d={s.d}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1}
            className={s.name === district ? "at-selected" : ""}
          >
            <title>{s.name}</title>
          </path>
        ))}
      </svg>

      {labels.map((l) => (
        <span
          className="at-label"
          data-map-label={l.name}
          key={l.name}
          style={{ left: l.x, top: l.y }}
        >
          {l.name}
          {prices[l.name] !== undefined && <b>{(prices[l.name]! / 10000).toFixed(1)} 萬</b>}
        </span>
      ))}
      {shapes.length > 0 && (
        <button
          type="button"
          disabled={local}
          className="at-badge"
          style={{ left: px(focus.x), top: py(focus.y) }}
          aria-label={district + "區域摘要"}
          onClick={() => {
            if (wide) dialog.current?.close();
            open();
          }}
        >
          {district}
          {price && <strong>中位 {price} 萬/坪</strong>}
        </button>
      )}
      {kind && (
        <div className="at-filter">
          {!wide && (
            <select
              aria-label="成交建物型態"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              {kinds.map((label, i) => (
                <option key={label} value={i}>
                  {label}
                </option>
              ))}
            </select>
          )}
          {wide && <span>{period}</span>}
          {Object.keys(prices).length > 0 && (
            <div className="at-legend" aria-label="每坪中位數色階，單位萬元">
              <span>萬/坪</span>
              {["<20", "20+", "40+", "60+"].map((label, i) => (
                <span key={label} data-band={i}>
                  {label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="at-tools">
        <button
          type="button"
          aria-label={wide ? "關閉" : "全螢幕"}
          ref={wide ? undefined : trigger}
          onClick={() => {
            if (wide) dialog.current?.close();
            else {
              setWide(true);
              dialog.current?.showModal();
            }
          }}
        >
          {wide ? <Minimize /> : <Maximize />}
        </button>
        <button type="button" aria-label="回到選區" onClick={() => resize(1)}>
          <LocateFixed />
        </button>
        <button
          type="button"
          disabled={zoom >= 8}
          aria-label="放大地圖"
          onClick={() => resize(zoom ? zoom * 2 : 1)}
        >
          <Plus />
        </button>
        <button
          type="button"
          disabled={!zoom}
          aria-label="縮小地圖"
          onClick={() => resize(zoom <= 0.5 ? 0 : zoom / 2)}
        >
          <Minus />
        </button>
      </div>
      <button type="button" className="at-extent" onClick={() => resize(0)}>
        {city.endsWith("縣") ? "全縣" : "全市"}
        {zoom ? " · " + Number(zoom.toFixed(2)) + "×" : "總覽"}
      </button>
    </div>
  );
  return (
    <>
      <div className="at-stage">
        {!wide &&
          (shapes.length ? (
            map
          ) : boundaries.isError ? (
            <div role="alert">
              無法載入區界。
              <button type="button" onClick={() => void boundaries.refetch()}>
                重新載入地圖
              </button>
            </div>
          ) : (
            <p role="status">正在載入區界…</p>
          ))}
      </div>
      {!local && <p className="at-note">行政區圖層 · 沒有可用成交座標，無法按距離查詢。</p>}
      <dialog
        ref={dialog}
        aria-label="全螢幕行政區地圖"
        onClose={() => {
          setWide(false);
          requestAnimationFrame(() => trigger.current?.focus());
        }}
      >
        {wide && (
          <>
            {!local && (
              <select
                aria-label="全螢幕選區"
                value={district}
                onChange={(e) => choose(e.target.value)}
              >
                {names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            )}
            {map}
          </>
        )}
      </dialog>
    </>
  );
}

export function BoundaryCredits() {
  return (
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
        使用。僅供區域瀏覽，部分小島及內環省略。亮色外框代表選區。歷史成交圖層以底色區分各區每坪中位數，標籤只代表行政區。
      </p>
    </details>
  );
}
