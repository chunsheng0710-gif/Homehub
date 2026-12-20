import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  authErrorMessage,
  emailSchema,
  firstValidationMessage,
  loginSchema,
  registerSchema,
} from "@/lib/auth-validation";
import { useAuth } from "./AuthProvider";

type Mode = "login" | "register" | "forgot";

export function AuthPage() {
  const { user, isLoading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [policyRead, setPolicyRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function changeMode(next: Mode) {
    if (busy) return;
    setMode(next);
    setError("");
    setSuccess("");
    setPassword("");
    setConfirmPassword("");
    setPolicyRead(false);
  }

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setError("");
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(firstValidationMessage(parsed.error));
      return;
    }
    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword(parsed.data);
      if (signInError) {
        setError(authErrorMessage(signInError));
        return;
      }
      await navigate({ to: "/account" });
    } catch {
      setError("暫時無法登入，請稍後再試。");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!policyRead) {
      setError("請先閱讀政策文件並勾選確認。");
      return;
    }
    const parsed = registerSchema.safeParse({ displayName, email, password, confirmPassword });
    if (!parsed.success) {
      setError(firstValidationMessage(parsed.error));
      return;
    }
    setBusy(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { display_name: parsed.data.displayName },
      },
    });
    setBusy(false);
    if (signUpError) {
      setError(authErrorMessage(signUpError));
      return;
    }
    setPassword("");
    setConfirmPassword("");
    if (data.session) {
      await navigate({ to: "/account" });
      return;
    }
    setSuccess("如果這個信箱可以註冊，我們已寄出驗證信。請開啟信中的連結，完成驗證後再登入。");
  }

  async function handleResend() {
    setError("");
    setSuccess("");
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(firstValidationMessage(parsed.error));
      return;
    }
    setBusy(true);
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: parsed.data,
        options: { emailRedirectTo: window.location.origin },
      });
      if (resendError?.status === 429) {
        setError("寄送過於頻繁，請稍後再試。");
        return;
      }
      setSuccess("若此信箱仍需驗證，請查收最新驗證信，舊連結可能已失效。");
    } catch {
      setError("暫時無法寄送，請稍後再試。");
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(firstValidationMessage(parsed.error));
      return;
    }
    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError?.status === 429) {
        setError("寄送過於頻繁，請稍後再試。");
        return;
      }
      setSuccess("如果這個信箱已註冊，我們已寄出密碼重設信。請檢查收件匣與垃圾郵件。");
    } catch {
      setError("暫時無法寄送，請稍後再試。");
    } finally {
      setBusy(false);
    }
  }

  if (!authLoading && user) {
    return (
      <section className="mx-auto max-w-md px-5 py-12 md:py-20">
        <div className="rounded-xl border border-border bg-card p-6 text-center md:p-8">
          <CheckCircle2 className="mx-auto size-10 text-sky-deep" />
          <h1 className="mt-4 text-2xl font-bold text-primary">你已登入 ARELVONI</h1>
          <p className="mt-2 text-sm text-muted-foreground">前往會員中心查看資料與房仲申請狀態。</p>
          <Button asChild className="mt-6 h-12 w-full rounded-xl">
            <Link to="/account">前往會員中心</Link>
          </Button>
          <Button
            variant="outline"
            className="mt-3 h-12 w-full rounded-xl"
            onClick={() => void signOut()}
          >
            登出
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-md px-5 py-10 md:py-16">
      <div className="rounded-xl border border-border bg-card p-6 md:p-8">
        <p className="text-xs font-semibold tracking-[0.2em] text-sky-deep">ARELVONI 會員</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-primary">
          {mode === "login" ? "歡迎回來" : mode === "register" ? "建立會員帳號" : "重設密碼"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {mode === "register"
            ? "註冊後請完成信箱驗證，新帳號一律為一般會員。"
            : "登入後即可管理收藏、找房紀錄與會員服務。"}
        </p>

        {mode !== "forgot" && (
          <div
            className="mt-6 grid grid-cols-2 rounded-xl bg-secondary p-1"
            aria-label="登入或註冊"
          >
            <button
              type="button"
              className={`min-h-11 rounded-lg text-base font-semibold ${mode === "login" ? "bg-card text-primary shadow-sm" : "text-muted-foreground"}`}
              onClick={() => changeMode("login")}
              aria-pressed={mode === "login"}
            >
              登入
            </button>
            <button
              type="button"
              className={`min-h-11 rounded-lg text-base font-semibold ${mode === "register" ? "bg-card text-primary shadow-sm" : "text-muted-foreground"}`}
              onClick={() => changeMode("register")}
              aria-pressed={mode === "register"}
            >
              免費註冊
            </button>
          </div>
        )}

        {mode === "forgot" && (
          <button
            type="button"
            className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-primary"
            onClick={() => changeMode("login")}
          >
            <ArrowLeft className="size-4" /> 返回登入
          </button>
        )}

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-lg bg-destructive/10 px-4 py-3 text-sm leading-6 text-destructive"
          >
            {error}
          </p>
        )}
        {success && (
          <p
            role="status"
            className="mt-5 rounded-lg bg-secondary px-4 py-3 text-sm leading-6 text-primary"
          >
            {success}
          </p>
        )}

        {mode === "login" && (
          <form className="mt-6 space-y-5" onSubmit={(event) => void handleLogin(event)} noValidate>
            <Field id="login-email" label="電子信箱" icon={<Mail className="size-4" />}>
              <Input
                id="login-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                className="h-12 rounded-lg text-base"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
            <Field id="login-password" label="密碼" icon={<LockKeyhole className="size-4" />}>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                className="h-12 rounded-lg text-base"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
            <Button type="submit" className="h-12 w-full rounded-xl" disabled={busy || authLoading}>
              {busy && <LoaderCircle className="animate-spin" />} 登入
            </Button>
            <button
              type="button"
              className="mx-auto block min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => changeMode("forgot")}
            >
              忘記密碼？
            </button>
            <button
              type="button"
              disabled={busy || authLoading}
              className="mx-auto block min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => void handleResend()}
            >
              重新寄送驗證信
            </button>
          </form>
        )}

        {mode === "register" && (
          <form
            className="mt-6 space-y-5"
            onSubmit={(event) => void handleRegister(event)}
            noValidate
          >
            <Field id="register-name" label="顯示名稱" icon={<UserRound className="size-4" />}>
              <Input
                id="register-name"
                autoComplete="name"
                maxLength={50}
                className="h-12 rounded-lg text-base"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
            <Field id="register-email" label="電子信箱" icon={<Mail className="size-4" />}>
              <Input
                id="register-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                className="h-12 rounded-lg text-base"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
            <Field
              id="register-password"
              label="密碼（至少 8 個字元）"
              icon={<LockKeyhole className="size-4" />}
            >
              <Input
                id="register-password"
                type="password"
                autoComplete="new-password"
                className="h-12 rounded-lg text-base"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
            <Field
              id="register-confirm"
              label="再次輸入密碼"
              icon={<LockKeyhole className="size-4" />}
            >
              <Input
                id="register-confirm"
                type="password"
                autoComplete="new-password"
                className="h-12 rounded-lg text-base"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
            <div className="space-y-3 rounded-lg border p-3 text-sm">
              <p>
                註冊前請閱讀
                <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="underline">
                  隱私權政策及個資告知
                </Link>
                及
                <Link to="/terms" target="_blank" rel="noopener noreferrer" className="underline">
                  服務條款
                </Link>
                （審核草案）。必要資料用於帳號驗證及服務，未提供則無法註冊。此確認不包含行銷同意。
              </p>
              <label className="flex min-h-11 items-start gap-2">
                <input
                  type="checkbox"
                  checked={policyRead}
                  disabled={busy}
                  onChange={(event) => setPolicyRead(event.target.checked)}
                />
                我已閱讀政策文件（草案驗收）
              </label>
            </div>
            <Button
              type="submit"
              className="h-12 w-full rounded-xl"
              disabled={busy || authLoading || !policyRead}
            >
              {busy && <LoaderCircle className="animate-spin" />} 註冊並寄出驗證信
            </Button>
          </form>
        )}

        {mode === "forgot" && (
          <form
            className="mt-6 space-y-5"
            onSubmit={(event) => void handleForgot(event)}
            noValidate
          >
            <Field
              id="forgot-email"
              label="註冊時使用的電子信箱"
              icon={<Mail className="size-4" />}
            >
              <Input
                id="forgot-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                className="h-12 rounded-lg text-base"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
                required
              />
            </Field>
            <Button type="submit" className="h-12 w-full rounded-xl" disabled={busy || authLoading}>
              {busy && <LoaderCircle className="animate-spin" />} 寄出密碼重設信
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}

function Field({
  id,
  label,
  icon,
  children,
}: {
  id: string;
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <Label htmlFor={id} className="mb-2 flex items-center gap-2 text-foreground">
        <span className="text-sky-deep" aria-hidden="true">
          {icon}
        </span>
        {label}
      </Label>
      {children}
    </div>
  );
}
