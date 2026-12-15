import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/AuthProvider";
import { Logo } from "./Logo";
import { NAV_ITEMS } from "./nav";

export function SiteHeader() {
  const { user, isLoading, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      toast.error("登出未完成，請稍後再試");
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex" aria-label="主選單">
          {NAV_ITEMS.slice(1, 4).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="rounded-full px-4 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-secondary hover:text-primary"
              activeProps={{ className: "text-primary bg-secondary" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {!isLoading &&
            (user ? (
              <>
                <Link
                  to="/account"
                  className="rounded-full px-4 py-2 text-sm font-medium text-primary hover:bg-secondary"
                >
                  會員中心
                </Link>
                <button
                  type="button"
                  className="hidden rounded-full border border-border px-4 py-2 text-sm font-medium text-primary hover:bg-secondary md:inline-flex"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                >
                  {signingOut ? "登出中…" : "登出"}
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden rounded-full px-4 py-2 text-sm font-medium text-primary hover:bg-secondary md:inline-flex"
                >
                  登入
                </Link>
                <Link
                  to="/login"
                  className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  免費註冊
                </Link>
              </>
            ))}
        </div>
      </div>
    </header>
  );
}
