import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/AuthPage";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { title: "登入與註冊｜ARELVONI 寓序里" },
      {
        name: "description",
        content: "使用電子信箱安全登入或註冊 ARELVONI，完成驗證後管理會員資料與房仲申請。",
      },
      { property: "og:title", content: "登入與註冊｜ARELVONI 寓序里" },
      {
        property: "og:description",
        content: "使用電子信箱安全登入或註冊 ARELVONI，完成驗證後管理會員資料與房仲申請。",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});
