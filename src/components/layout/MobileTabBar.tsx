import { Link, useLocation } from "@tanstack/react-router";
import { Home, Search, Map, Heart, UserRound } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
export function MobileTabBar() {
  const { user } = useAuth();
  const { pathname, hash, searchStr } = useLocation();
  const tabs = [
    ["首頁", "/", "", Home],
    ["找房", "/buy", "", Search],
    ["地圖", "/", "market-heading", Map],
    ["收藏", user ? "/account" : "/login", user ? "account-search" : "favorites", Heart],
    ["我的", user ? "/account" : "/login", "", UserRound],
  ] as const;
  const active =
    pathname === "/"
      ? hash === "market-heading" || new URLSearchParams(searchStr).get("view") === "market"
        ? 2
        : 0
      : ["/buy", "/rent"].includes(pathname) || pathname.startsWith("/property/")
        ? 1
        : ["favorites", "account-search"].includes(hash)
          ? 3
          : 4;
  return (
    <nav
      aria-label="底部選單"
      className="av-tabbar res-nav fixed inset-x-0 bottom-0 z-40 md:hidden pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 relative">
        <i
          aria-hidden="true"
          className={
            [
              "translate-x-0",
              "translate-x-full",
              "translate-x-[200%]",
              "translate-x-[300%]",
              "translate-x-[400%]",
            ][active]
          }
        />
        {tabs.map(([label, to, target, Icon], i) => (
          <Link
            key={label}
            to={to}
            hash={target}
            search={i === 2 ? { view: "market" } : {}}
            activeProps={{ "aria-current": active === i ? "page" : undefined }}
            aria-current={active === i ? "page" : undefined}
            data-current={active === i}
            className="relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs"
          >
            <Icon size={21} strokeWidth={active === i ? 2 : 1.6} />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
