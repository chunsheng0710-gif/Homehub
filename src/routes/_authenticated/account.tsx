import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Briefcase,
  CalendarDays,
  CheckCircle2,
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
import { applyForAgent, getMyAccount } from "@/lib/account.functions";

const accountQueryOptions = queryOptions({
  queryKey: ["my-account"],
  queryFn: () => getMyAccount(),
});

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({
    meta: [
      { title: "會員中心｜HOMEHUB 房域" },
      { name: "description", content: "查看 HOMEHUB 會員資料、帳號角色與房仲申請狀態。" },
      { property: "og:title", content: "會員中心｜HOMEHUB 房域" },
      { property: "og:description", content: "查看 HOMEHUB 會員資料、帳號角色與房仲申請狀態。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(accountQueryOptions),
  component: AccountPage,
});

const roleNames = { consumer: "一般會員", agent: "房仲會員", admin: "管理員" } as const;
const applicationNames = {
  pending: "審核中",
  approved: "已核准",
  rejected: "未核准",
  needs_revision: "待補件",
} as const;

function AccountPage() {
  const { data } = useSuspenseQuery(accountQueryOptions);
  const queryClient = useQueryClient();
  const { signOut } = useAuth();
  const [applying, setApplying] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleApply() {
    setApplying(true);
    try {
      await applyForAgent({ data: {} });
      await queryClient.invalidateQueries({ queryKey: ["my-account"] });
      toast.success("房仲申請已送出，目前為審核中");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "申請未送出，請稍後再試");
    } finally {
      setApplying(false);
    }
  }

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
    <section className="mx-auto max-w-3xl px-5 py-10 md:py-16">
      <p className="text-xs font-semibold tracking-[0.2em] text-sky-deep">MEMBER CENTER</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-primary">會員中心</h1>
          <p className="mt-2 text-sm text-muted-foreground">管理你的會員資料與房仲申請。</p>
        </div>
        <Button
          variant="outline"
          className="h-11 rounded-full"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
        >
          {signingOut ? <LoaderCircle className="animate-spin" /> : <LogOut />} 登出
        </Button>
      </div>

      <div className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-card md:p-8">
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
            <UserRound className="size-6" />
          </span>
          <div>
            <h2 className="text-xl font-bold text-primary">{data.profile.display_name}</h2>
            <p className="text-sm text-muted-foreground">
              {data.profile.status === "active" ? "帳號正常" : "帳號已停用"}
            </p>
          </div>
        </div>
        <dl className="mt-6 space-y-4 border-t border-border pt-6 text-sm">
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
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-card md:p-8">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-soft text-primary">
            <Briefcase className="size-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-primary">申請成為房仲</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              送出後會以「審核中」保存。未來管理員核准前，不會取得房仲角色或物件刊登權限。
            </p>
          </div>
        </div>
        {data.agentApplication ? (
          <div className="mt-5 flex items-start gap-3 rounded-xl bg-secondary p-4" role="status">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-sky-deep" />
            <div>
              <p className="font-semibold text-primary">
                申請狀態：{applicationNames[data.agentApplication.status]}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                送出日期：
                {new Intl.DateTimeFormat("zh-TW", { dateStyle: "long" }).format(
                  new Date(data.agentApplication.created_at),
                )}
              </p>
            </div>
          </div>
        ) : (
          <Button
            className="mt-5 h-12 w-full rounded-full sm:w-auto sm:px-8"
            onClick={() => void handleApply()}
            disabled={applying || data.profile.status !== "active"}
          >
            {applying && <LoaderCircle className="animate-spin" />} 送出房仲申請
          </Button>
        )}
      </div>
    </section>
  );
}
