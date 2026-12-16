import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, LoaderCircle, LockKeyhole } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  authErrorMessage,
  firstValidationMessage,
  resetPasswordSchema,
} from "@/lib/auth-validation";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "設定新密碼｜ARELVONI 寓序里" },
      { name: "description", content: "透過密碼重設信的安全連結設定 ARELVONI 新密碼。" },
      { property: "og:title", content: "設定新密碼｜ARELVONI 寓序里" },
      { property: "og:description", content: "透過密碼重設信的安全連結設定 ARELVONI 新密碼。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [validLink, setValidLink] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    if (hash.get("type") !== "recovery") {
      setReady(true);
      return;
    }
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setValidLink(Boolean(data.session));
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setError(firstValidationMessage(parsed.error));
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });
    setBusy(false);
    if (updateError) {
      setError(authErrorMessage(updateError));
      return;
    }
    setPassword("");
    setConfirmPassword("");
    setSuccess(true);
  }

  return (
    <section className="mx-auto max-w-md px-5 py-12 md:py-20">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-card md:p-8">
        <LockKeyhole className="size-9 text-sky-deep" />
        <h1 className="mt-4 text-3xl font-bold text-primary">設定新密碼</h1>
        {!ready && <p className="mt-4 text-sm text-muted-foreground">正在確認重設連結…</p>}
        {ready && !validLink && !success && (
          <>
            <p role="alert" className="mt-4 text-sm leading-6 text-destructive">
              這個重設連結無效或已過期，請重新申請密碼重設信。
            </p>
            <Button asChild className="mt-6 h-12 w-full rounded-full">
              <Link to="/login">返回登入</Link>
            </Button>
          </>
        )}
        {success && (
          <div role="status">
            <CheckCircle2 className="mt-5 size-8 text-sky-deep" />
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              密碼已更新，你現在可以使用新密碼登入。
            </p>
            <Button asChild className="mt-6 h-12 w-full rounded-full">
              <Link to="/account">前往會員中心</Link>
            </Button>
          </div>
        )}
        {ready && validLink && !success && (
          <form
            className="mt-6 space-y-5"
            onSubmit={(event) => void handleSubmit(event)}
            noValidate
          >
            {error && (
              <p
                role="alert"
                className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {error}
              </p>
            )}
            <div>
              <Label htmlFor="new-password" className="mb-2 block">
                新密碼（至少 8 個字元）
              </Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                className="h-12"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
                required
              />
            </div>
            <div>
              <Label htmlFor="confirm-new-password" className="mb-2 block">
                再次輸入新密碼
              </Label>
              <Input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                className="h-12"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={busy}
                required
              />
            </div>
            <Button type="submit" className="h-12 w-full rounded-full" disabled={busy}>
              {busy && <LoaderCircle className="animate-spin" />} 更新密碼
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}
