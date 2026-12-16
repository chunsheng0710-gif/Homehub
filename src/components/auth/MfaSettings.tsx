import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { assertSessionOwner } from "@/lib/private-cache";

type Factor = { id: string; friendly_name?: string };
type Enrollment = { id: string; secret: string };

export function MfaSettings({ userId }: { userId: string }) {
  const client = useQueryClient();
  const busyRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState<Factor[]>([]);
  const [factorId, setFactorId] = useState("");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [aal2, setAal2] = useState(false);
  const [message, setMessage] = useState("");

  async function checkOwner() {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw new Error("Session unavailable");
    assertSessionOwner(userId, data.user.id);
  }

  async function refresh() {
    await checkOwner();
    const factors = await supabase.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level.error) throw level.error;
    await checkOwner();
    const list = factors.data.totp.filter((factor) => factor.status === "verified");
    setVerified(list);
    setFactorId((previous) => {
      const selected = list.find((factor) => factor.id === previous);
      return selected?.id ?? list[0]?.id ?? "";
    });
    setAal2(level.data.currentLevel === "aal2");
    setLoaded(true);
  }

  async function run(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      await checkOwner();
      await action();
    } catch {
      setMessage("操作未完成，請確認登入狀態、驗證碼或網路後再試。");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function enroll() {
    if (!loaded || enrollment || (verified.length > 0 && !aal2)) return;
    // Refresh the server state before any enrollment or cleanup.
    const factors = await supabase.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level.error) throw level.error;
    await checkOwner();
    const hasVerified = factors.data.all.some((factor) => factor.status === "verified");
    if (hasVerified && level.data.currentLevel !== "aal2") {
      await refresh();
      return;
    }
    // Only remove incomplete first enrollments at AAL1. Supabase itself
    // rejects removal of a verified factor at AAL1, including concurrent changes.
    if (!hasVerified && level.data.currentLevel === "aal1") {
      for (const factor of factors.data.all) {
        if (factor.factor_type !== "totp" || factor.status !== "unverified") continue;
        await checkOwner();
        const removal = await supabase.auth.mfa.unenroll({ factorId: factor.id });
        if (removal.error) throw removal.error;
      }
    }
    await checkOwner();
    const result = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "HOMEHUB " + crypto.randomUUID(),
    });
    if (result.error) throw result.error;
    await checkOwner();
    setEnrollment({ id: result.data.id, secret: result.data.totp.secret });
    setCode("");
  }

  async function verify() {
    if (!/^\d{6}$/.test(code)) return;
    const id = enrollment?.id ?? factorId;
    if (!id) return;
    const result = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
    setCode("");
    if (result.error) throw result.error;
    await checkOwner();
    setEnrollment(null);
    await refresh();
    await client.invalidateQueries({ queryKey: ["private", userId] });
    setMessage("驗證成功，請確認目前登入安全等級。");
  }

  async function cancelEnrollment() {
    if (!enrollment) return;
    const result = await supabase.auth.mfa.unenroll({ factorId: enrollment.id });
    if (result.error) throw result.error;
    await checkOwner();
    setEnrollment(null);
    setCode("");
    await refresh();
  }

  const assuranceMessage = aal2 ? "目前登入已通過雙重驗證" : "目前登入尚未通過雙重驗證";

  return (
    <section className="mt-6 min-w-0 space-y-3 rounded-2xl border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-bold">帳號安全與雙重驗證</h2>
      <p className="text-sm text-muted-foreground">
        使用驗證器產生的六位數代碼。創辦人管理功能必須通過雙重驗證。
      </p>
      {!open ? (
        <Button
          variant="outline"
          onClick={() => {
            setOpen(true);
            void run(refresh);
          }}
        >
          設定雙重驗證
        </Button>
      ) : (
        <>
          <Button
            variant="outline"
            disabled={busy || !!enrollment}
            onClick={() => void run(refresh)}
          >
            重新確認驗證狀態
          </Button>
          {loaded && <p role="status">{assuranceMessage}</p>}
          {loaded && !enrollment && (verified.length === 0 || aal2) && (
            <Button disabled={busy} onClick={() => void run(enroll)}>
              {verified.length ? "新增備用驗證器" : "綁定驗證器"}
            </Button>
          )}
          {enrollment && (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm">
                在 iPhone 的「密碼」App 新增驗證碼，或使用獨立驗證器。手動輸入下方設定金鑰。
              </p>
              <p className="text-sm">請勿分享、截圖或傳送金鑰。</p>
              <p className="break-all font-mono text-sm">{enrollment.secret}</p>
              <Button variant="outline" disabled={busy} onClick={() => void run(cancelEnrollment)}>
                取消本次綁定
              </Button>
            </div>
          )}
          {!enrollment && verified.length > 0 && !aal2 && (
            <label className="block text-sm">
              驗證器
              <select
                className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
                value={factorId}
                disabled={busy}
                onChange={(event) => setFactorId(event.target.value)}
              >
                {verified.map((factor, index) => (
                  <option key={factor.id} value={factor.id}>
                    {factor.friendly_name || `驗證器 ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(enrollment || (verified.length > 0 && !aal2)) && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run(verify);
              }}
            >
              <label className="block text-sm">
                六位數驗證碼
                <input
                  className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  disabled={busy}
                  onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))}
                />
              </label>
              <Button type="submit" disabled={busy || !/^\d{6}$/.test(code)}>
                確認雙重驗證
              </Button>
            </form>
          )}
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            建議先以雙重驗證登入，再綁定另一部裝置作為備用驗證器。
          </p>
          <p className="text-xs text-muted-foreground">
            若全部遺失，須透過受信任的管理流程復原；目前不提供自行關閉雙重驗證。
          </p>
        </>
      )}
    </section>
  );
}
