import { Link } from "@tanstack/react-router";

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2" aria-label="HOMEHUB 房域 首頁">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" className="fill-primary" />
        <path d="M8 16.5 16 9l8 7.5V24h-5.5v-5h-5v5H8z" className="fill-sky" />
      </svg>
      <span className="leading-none">
        <span className="block text-base font-bold tracking-tight text-primary">HOMEHUB</span>
        <span className="block text-[11px] tracking-[0.3em] text-muted-foreground">房域</span>
      </span>
    </Link>
  );
}
