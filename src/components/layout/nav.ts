import { Home, KeyRound, Building2, Briefcase, UserRound } from "lucide-react";

export const NAV_ITEMS = [
  { to: "/", label: "首頁", icon: Home },
  { to: "/buy", label: "買屋", icon: Building2 },
  { to: "/rent", label: "租屋", icon: KeyRound },
  { to: "/agent", label: "經紀人", icon: Briefcase },
  { to: "/login", label: "登入", icon: UserRound },
] as const;
