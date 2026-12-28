import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

function Slides({
  images,
  title,
  index,
  onIndex,
  onOpen,
  full,
  sample = true,
}: {
  images: string[];
  title: string;
  index: number;
  onIndex: (i: number) => void;
  onOpen?: (i: number) => void;
  full?: boolean;
  sample?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const n = Math.max(0, Math.min(images.length - 1, i));
    el.scrollTo({
      left: n * el.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  return (
    <div className="relative size-full">
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget;
          onIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="物件照片"
      >
        {images.map((src, i) => (
          <div key={src + i} className="relative size-full shrink-0 snap-center">
            {onOpen ? (
              <button
                type="button"
                onClick={() => onOpen(i)}
                className="size-full"
                aria-label={`全螢幕查看第 ${i + 1} 張照片`}
              >
                <img
                  src={src}
                  alt={`${title} 第 ${i + 1} 張${sample ? "（範例照片）" : ""}`}
                  width={1200}
                  height={900}
                  loading={i === 0 ? "eager" : "lazy"}
                  decoding="async"
                  onLoad={(e) => e.currentTarget.classList.add("av-loaded")}
                  className="av-progressive size-full object-cover"
                />
              </button>
            ) : (
              <ZoomImage
                src={src}
                alt={title + " 第 " + (i + 1) + " 張" + (sample ? "（範例照片）" : "")}
                active={full === true && i === index}
              />
            )}
          </div>
        ))}
      </div>
      {images.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={index === 0}
            aria-label="上一張"
            className="absolute left-3 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-background/90 text-primary shadow disabled:opacity-40 md:grid"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={index === images.length - 1}
            aria-label="下一張"
            className="absolute right-3 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-background/90 text-primary shadow disabled:opacity-40 md:grid"
          >
            <ChevronRight className="size-5" />
          </button>
        </>
      )}
      <p className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white tabular-nums">
        {index + 1} / {images.length}
      </p>
    </div>
  );
}

export function PhotoGallery({
  images,
  title,
  badge,
  sample = true,
}: {
  images: string[];
  title: string;
  badge?: React.ReactNode;
  sample?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [fullIndex, setFullIndex] = useState(0);
  const openAt = (i: number) => {
    setFullIndex(i);
    setOpen(true);
  };
  return (
    <div className="relative aspect-[4/3] overflow-hidden bg-muted md:aspect-[16/9] md:rounded-2xl">
      <Slides
        images={images}
        title={title}
        index={index}
        onIndex={setIndex}
        onOpen={openAt}
        sample={sample}
      />
      <div className="pointer-events-none absolute left-3 top-3">{badge}</div>
      <button
        type="button"
        onClick={() => openAt(index)}
        className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-background/90 px-3 py-1.5 text-xs font-semibold text-primary shadow"
      >
        <Expand className="size-3.5" />
        全螢幕
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="h-dvh max-w-none border-0 !bg-black p-0 sm:rounded-none [&>button:last-child]:hidden">
          <DialogTitle className="sr-only">{title} 照片</DialogTitle>
          <DialogDescription className="sr-only">
            左右滑動瀏覽照片，雙指縮放或使用放大按鈕
          </DialogDescription>
          <FullView images={images} title={title} start={fullIndex} sample={sample} />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="關閉全螢幕"
            className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-10 grid size-10 place-items-center rounded-full bg-white/90 text-primary"
          >
            <X className="size-5" />
          </button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FullView({
  images,
  title,
  start,
  sample,
}: {
  images: string[];
  title: string;
  start: number;
  sample: boolean;
}) {
  const [i, setI] = useState(start);
  const initialized = useRef(false);
  return (
    <div
      className="size-full"
      ref={(el) => {
        const s = el?.firstElementChild?.firstElementChild as HTMLDivElement | undefined;
        if (s && !initialized.current) {
          initialized.current = true;
          s.scrollLeft = start * s.clientWidth;
        }
      }}
    >
      <Slides images={images} title={title} index={i} onIndex={setI} full sample={sample} />
    </div>
  );
}

function ZoomImage({ src, alt, active }: { src: string; alt: string; active: boolean }) {
  const [scale, setScale] = useState(1);
  const gesture = useRef<{ distance: number; scale: number } | null>(null);
  const zoom = active ? scale : 1;
  const distance = (touches: React.TouchList) =>
    Math.hypot(
      touches[0]!.clientX - touches[1]!.clientX,
      touches[0]!.clientY - touches[1]!.clientY,
    );
  return (
    <div className="size-full overflow-auto">
      <img
        src={src}
        alt={alt}
        decoding="async"
        loading={active ? "eager" : "lazy"}
        draggable={false}
        onDoubleClick={() => setScale(zoom > 1 ? 1 : 2)}
        style={{
          width: zoom * 100 + "%",
          height: zoom * 100 + "%",
          maxWidth: "none",
          touchAction: "pan-x pan-y",
        }}
        className="object-contain"
        onTouchStart={(e) => {
          if (e.touches.length === 2)
            gesture.current = { distance: Math.max(1, distance(e.touches)), scale: zoom };
        }}
        onTouchMove={(e) => {
          if (gesture.current && e.touches.length === 2)
            setScale(
              Math.max(
                1,
                Math.min(
                  4,
                  (gesture.current.scale * distance(e.touches)) / gesture.current.distance,
                ),
              ),
            );
        }}
        onTouchEnd={() => {
          gesture.current = null;
        }}
        onTouchCancel={() => {
          gesture.current = null;
        }}
      />
      {active && (
        <button
          type="button"
          className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 min-h-11 rounded-full bg-black/70 px-4 text-sm text-white"
          onClick={() => setScale(zoom > 1 ? 1 : 2)}
        >
          {zoom > 1 ? "還原照片" : "放大照片"}
        </button>
      )}
    </div>
  );
}
