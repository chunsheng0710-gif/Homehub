import { Logo } from "./Logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-secondary/50 pb-24 md:pb-0">
      <div className="mx-auto max-w-6xl space-y-4 px-5 py-10">
        <Logo />
        <p className="max-w-xl text-sm text-muted-foreground">
          ARELVONI 寓序里，從台中出發的找房平台。協助買方、租客、屋主與經紀人更輕鬆地找到彼此。
        </p>
        <p className="text-xs text-muted-foreground">
          © 2026 ARELVONI 寓序里・示範版本。所有物件皆為虛構範例資料，非真實房屋資訊。
        </p>
      </div>
    </footer>
  );
}
