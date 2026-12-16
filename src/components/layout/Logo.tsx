import { Link } from "@tanstack/react-router";

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2" aria-label="ARELVONI 寓序里 首頁">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#101C2B" />
        <path d="M7 25 16 6l9 19h-5l-4-10-4 10zM13 21h6l1.5 3h-9z" fill="#F6F5F0" />
      </svg>
      <span className="leading-none">
        <span className="block text-base font-bold tracking-tight text-primary">ARELVONI</span>
        <span className="block text-[11px] tracking-[0.3em] text-muted-foreground">寓序里</span>
      </span>
    </Link>
  );
}
