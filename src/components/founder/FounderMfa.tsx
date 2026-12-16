import { useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export function FounderMfa({
  userId,
  onVerified,
}: {
  userId: string;
  onVerified: () => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function verify() {
    if (busy || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setMessage("");
    try {
      const before = await supabase.auth.getSession();
      if (before.error || before.data.session?.user.id !== userId) throw new Error("session");
      const factors = await supabase.auth.mfa.listFactors();
      if (factors.error) throw new Error("factors");
      const verified = factors.data.totp.filter((factor) => factor.status === "verified");
      if (verified.length !== 1) {
        setMessage("請由安全帳號管理程序確認唯一可用的驗證器，再重新登入。");
        return;
      }
      const result = await supabase.auth.mfa.challengeAndVerify({
        factorId: verified[0]!.id,
        code,
      });
      if (result.error) throw new Error("verification");
      const after = await supabase.auth.getSession();
      if (after.error || after.data.session?.user.id !== userId) throw new Error("session");
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error || assurance.data.currentLevel !== "aal2") throw new Error("assurance");
      await onVerified();
    } catch {
      setMessage("驗證失敗，請確認動態密碼及目前登入帳號。");
    } finally {
      setCode("");
      setBusy(false);
    }
  }

  return (
    <section aria-label="創辦人雙重驗證" className="mt-6 space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">創辦人雙重驗證</h2>
      <p className="text-sm text-muted-foreground">
        請使用已綁定的驗證器產生六位數動態密碼。驗證完成前不開放管理權限。
      </p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void verify();
        }}
      >
        <label className="block">
          驗證器動態密碼
          <input
            className="mt-1 w-full rounded-lg border bg-background p-3"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            maxLength={6}
            disabled={busy}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          />
        </label>
        <Button type="submit" disabled={busy || !/^\d{6}$/.test(code)}>
          {busy ? "驗證中…" : "完成雙重驗證"}
        </Button>
      </form>
      {message && <p role="alert">{message}</p>}
      <p className="text-xs text-muted-foreground">
        遺失驗證器時，須走受控帳號復原程序，不提供跳過驗證的入口。
      </p>
    </section>
  );
}
