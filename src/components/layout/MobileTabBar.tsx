import { Link } from "@tanstack/react-router";
import { useAuth } from "@/components/auth/AuthProvider";
import { NAV_ITEMS } from "./nav";

export function MobileTabBar() {
  const { user } = useAuth();
  return (
    <nav
      aria-label="底部選單"
      className="av-tabbar fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
          const isMemberItem = to === "/login";
          return (
            <li key={to}>
              <Link
                to={isMemberItem && user ? "/account" : to}
                activeOptions={{ exact: to === "/" }}
                className="flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-xs font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring"
                activeProps={{ className: "text-primary font-semibold" }}
              >
                <span className="flex h-7 w-11 items-center justify-center rounded-full bg-transparent [[aria-current=page]_&]:bg-secondary">
                  <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
                </span>
                {isMemberItem && user ? "會員" : label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
