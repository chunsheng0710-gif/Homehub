import { CaseNotice } from "@/components/trust/Cases";
import { Match } from "@/components/Match";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Briefcase,
  CalendarDays,
  LoaderCircle,
  LogOut,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { MfaSettings } from "@/components/auth/MfaSettings";
import { getMyAccount } from "@/lib/account.functions";
import { FounderHQ } from "@/components/founder/FounderHQ";
import { MemberWorkspace } from "@/components/member/MemberWorkspace";
import { InquiryWorkspace, NoticeLink } from "@/components/member/InquiryWorkspace";
import { OwnSubscriptions } from "@/components/agent/OwnSubscriptions";
import { AgentQualification } from "@/components/agent/AgentQualification";
import { AdminReview } from "@/components/agent/AdminReview";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";

const accountQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: privateQueryKey("account", userId),
    queryFn: async () => {
      const data = await getMyAccount();
      assertSessionOwner(userId, data.profile.id);
      return data;
    },
    staleTime: 0,
  });

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({
    meta: [
      { title: "會員中心｜ARELVONI 寓序里" },
      { name: "description", content: "查看 ARELVONI 會員資料、帳號角色與房仲申請狀態。" },
      { property: "og:title", content: "會員中心｜ARELVONI 寓序里" },
      { property: "og:description", content: "查看 ARELVONI 會員資料、帳號角色與房仲申請狀態。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AccountPage,
});

const roleNames = { consumer: "一般會員", agent: "房仲會員", admin: "管理員" } as const;

function AccountPage() {
  const { user, isLoading } = useAuth();
  if (isLoading || !user) return <p>確認登入身分中…</p>;
  return <AccountContent key={user.id} userId={user.id} />;
}

function AccountContent({ userId }: { userId: string }) {
  const { data } = useSuspenseQuery(accountQueryOptions(userId));
  const { signOut } = useAuth();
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
    <section className="mx-auto max-w-5xl px-5 py-6 md:py-10">
      <p className="av-kicker text-sky-deep">MEMBER CENTER</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-primary">會員中心</h1>
        </div>
        <Button
          variant="outline"
          className="h-11 rounded-xl"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
        >
          {signingOut ? <LoaderCircle className="animate-spin" /> : <LogOut />} 登出
        </Button>
      </div>

      {data.profile.status === "active" && (
        <section
          aria-label="房仲刊登服務"
          className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-primary p-2 text-primary-foreground"
        >
          {data.roles.includes("agent") && data.agentApplication?.status === "approved" ? (
            <>
              <Link
                className="grid min-h-12 place-items-center rounded-xl bg-white font-bold text-[#0B1B32]"
                to="/agent"
                reloadDocument
                search={{ create: true }}
              >
                刊登物件
              </Link>
              <Link className="grid min-h-11 place-items-center font-semibold" to="/agent">
                房仲後台
              </Link>
            </>
          ) : (
            <a
              className="grid col-span-2 min-h-11 place-items-center font-semibold"
              href="#account-qualification"
            >
              {data.agentApplication?.status === "pending"
                ? "房仲審核中 · 查看進度"
                : data.agentApplication?.status === "approved"
                  ? "資格已核准 · 請重新確認刊登權限"
                  : data.agentApplication
                    ? "修正資料並重新送審"
                    : "想刊登物件？申請房仲資格"}
            </a>
          )}
        </section>
      )}
      {data.profile.status === "active" && (
        <nav aria-label="會員中心快速導覽" className="av-quick-nav mt-4">
          <a href="#account-search">找房中心</a>
          <a href="#account-inquiries">物件詢問</a>
          {data.roles.includes("agent") && <a href="#agent-contacts">房仲詢問</a>}
          {data.roles.includes("agent") && <a href="#account-plan">刊登方案</a>}
          <a href="#account-security">帳號安全</a>
          <a href="#account-qualification">
            {data.roles.includes("agent") ? "房仲資格" : "房仲申請"}
          </a>
        </nav>
      )}

      {data.profile.status === "active" && (
        <section aria-label="通知中心" className="rounded-2xl mt-4 p-4 bg-secondary space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">通知中心</h2>
            <a className="underline py-2 text-sm" href="#my-alerts">
              新上架與收藏降價
            </a>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <CaseNotice owner={userId} />
            <NoticeLink userId={userId} scope="consumer" />
            {data.roles.includes("agent") && <NoticeLink userId={userId} scope="agent" />}
          </div>
          <p className="text-xs text-muted-foreground">
            各取最近 50 件，含新詢問、待確認看房或對方最後回覆。同一案件只計一次。
          </p>
        </section>
      )}
      <div className="av-surface mt-6 p-5 md:p-8">
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
            <UserRound className="size-6" />
          </span>
          <div className="min-w-0">
            <h2 className="break-words text-xl font-semibold text-primary">
              {data.profile.display_name}
            </h2>
            <p className="text-sm text-muted-foreground">
              {data.profile.status === "active" ? "帳號正常" : "帳號已停用"}
            </p>
          </div>
        </div>
        <details className="mt-2">
          <summary className="py-3 cursor-pointer font-semibold">查看信箱、註冊日期與身分</summary>
          <dl className="grid gap-4 border-t border-border pt-5 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 size-4 shrink-0 text-sky-deep" />
              <div>
                <dt className="text-muted-foreground">電子信箱</dt>
                <dd className="mt-1 break-all font-medium text-foreground">{data.profile.email}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-sky-deep" />
              <div>
                <dt className="text-muted-foreground">加入日期</dt>
                <dd className="mt-1 font-medium text-foreground">
                  {new Intl.DateTimeFormat("zh-TW", { dateStyle: "long" }).format(
                    new Date(data.profile.created_at),
                  )}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-sky-deep" />
              <div>
                <dt className="text-muted-foreground">帳號角色</dt>
                <dd className="mt-1 font-medium text-foreground">
                  {data.roles.map((role) => roleNames[role]).join("、") || "一般會員"}
                </dd>
              </div>
            </div>
          </dl>
        </details>
      </div>

      {data.profile.status === "active" && (
        <div id="account-security" className="av-anchor">
          <MfaSettings key={userId} userId={userId} />
        </div>
      )}
      {data.profile.status === "active" && <FounderHQ key={userId} userId={userId} />}
      {data.profile.status === "active" && (
        <div id="account-search" className="av-anchor">
          {import.meta.env["VITE_BUYER_WORKSPACE"] === "1" && (
            <a
              className="block my-4 rounded-2xl bg-primary text-primary-foreground p-4"
              href="/buyer"
            >
              購屋決策中心 · 智慧搜尋、計畫與比較 →
            </a>
          )}
          <Match key={"match" + userId} userId={userId} />
          <MemberWorkspace key={userId} userId={userId} />
        </div>
      )}
      {data.profile.status === "active" && (
        <div id="account-inquiries" className="av-anchor">
          <InquiryWorkspace userId={userId} scope="consumer" />
        </div>
      )}
      {data.profile.status === "active" && data.roles.includes("agent") && (
        <section id="agent-contacts" className="av-anchor" aria-label="房仲工作區">
          <InquiryWorkspace userId={userId} scope="agent" />
        </section>
      )}
      {data.profile.status === "active" && data.roles.includes("agent") && (
        <div id="account-plan" className="av-anchor">
          <OwnSubscriptions key={userId} userId={userId} />
        </div>
      )}

      <div id="account-qualification" className="av-anchor av-surface mt-6 p-5 md:p-8">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-soft text-primary">
            <Briefcase className="size-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-primary">
              {data.roles.includes("agent") ? "我的房仲資格" : "申請成為房仲"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {data.roles.includes("agent")
                ? "查看資格狀態與審核紀錄。"
                : "核准後即可在會員中心刊登物件。"}
            </p>
          </div>
        </div>
        {data.profile.status === "active" && (
          <AgentQualification email={data.profile.email} userId={data.profile.id} />
        )}
      </div>
      {data.profile.status === "active" && data.roles.includes("admin") && (
        <AdminReview userId={data.profile.id} />
      )}
    </section>
  );
}
