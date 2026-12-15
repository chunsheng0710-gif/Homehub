import { Link } from "@tanstack/react-router";
import { useAuth } from "@/components/auth/AuthProvider";
import { NAV_ITEMS } from "./nav";

export function MobileTabBar() {
  const { user } = useAuth();
  return (
    <nav
      aria-label="底部選單"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
          const isMemberItem = to === "/login";
          return (
            <li key={to}>
              <Link
                to={isMemberItem && user ? "/account" : to}
                activeOptions={{ exact: to === "/" }}
                className="flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground"
                activeProps={{ className: "text-primary" }}
              >
                <Icon className="size-5" strokeWidth={1.8} />
                {isMemberItem && user ? "會員" : label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
