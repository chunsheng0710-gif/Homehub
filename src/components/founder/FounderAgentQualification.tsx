import { useState, type FormEvent } from "react";
import { setAgentProQualification } from "@/lib/agent-pro.functions";
import { assertSessionOwner } from "@/lib/private-cache";

export function FounderAgentQualification({ userId }: { userId: string }) {
  const [revoke, setRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const element = event.currentTarget;
    const data = new FormData(element);
    if (!data.has("confirmed")) return;
    setBusy(true);
    setMessage("");
    try {
      const validUntil = revoke
        ? null
        : new Date(String(data.get("expiry")) + "T23:59:59+08:00").toISOString();
      const result = await setAgentProQualification({
        data: {
          expectedOwner: userId,
          targetId: String(data.get("target")),
          validUntil,
          reason: String(data.get("reason")),
        },
      });
      assertSessionOwner(userId, result.ownerId);
      element.reset();
      setMessage("資格核驗已更新。");
    } catch {
      setMessage("未完成核驗。請確認 MFA、房仲資格與日期。");
    } finally {
      setBusy(false);
    }
  }
  const inputClass = "min-h-11 w-full rounded-lg border bg-background px-3 text-base";
  return (
    <form onSubmit={(e) => void save(e)} className="mt-6 space-y-3 rounded-xl border p-4">
      <h2 className="text-lg font-semibold">房仲名片資格效期核驗</h2>
      <p className="text-sm text-muted-foreground">
        僅限創辦人於查證真實資格後操作，不會新增房仲角色、審核資格或發放優惠。
      </p>
      <fieldset disabled={busy} className="space-y-3">
        <label className="block">
          房仲會員 UID
          <input name="target" required className={inputClass} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={revoke} onChange={(e) => setRevoke(e.target.checked)} />
          撤銷公開名片資格
        </label>
        {!revoke && (
          <label className="block">
            核驗有效期限（台灣時間）
            <input type="date" name="expiry" required className={inputClass} />
          </label>
        )}
        <label className="block">
          核驗或撤銷原因（不填證件影像或完整證號）
          <textarea name="reason" required maxLength={500} className={inputClass} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="confirmed" required />
          我已核對真實資格及本次異動對象
        </label>
        <button type="submit" className="min-h-11 rounded-lg border px-4">
          {revoke ? "確認撤銷" : "確認核驗效期"}
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
