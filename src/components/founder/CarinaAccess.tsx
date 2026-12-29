import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

const report = z.object({
  expires: z.string().nullable(),
  events: z.array(
    z.object({
      id: z.number(),
      occurred_at: z.string(),
      action: z.string(),
      application_id: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  ),
});
const labels: Record<string, string> = {
  authorize: "授權",
  revoke: "撤銷",
  pending: "讀取待審",
  approved: "核准",
  rejected: "拒絕",
  needs_revision: "退回補件",
};
export function CarinaAccess() {
  const [data, setData] = useState<z.infer<typeof report>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [fingerprint, setFingerprint] = useState("");
  const [confirm, setConfirm] = useState(false);
  const valid = /^carina-sha256:[0-9a-f]{64}$/.test(fingerprint);
  async function run(action: "authorize" | "revoke" | "status") {
    if (busy || (action === "authorize" && (!valid || !confirm))) return;
    setBusy(true);
    setError(false);
    setData(undefined);
    try {
      const result = await supabase.rpc("carina_control", {
        _action: action,
        ...(action === "authorize" ? { _fingerprint: fingerprint } : {}),
      });
      if (result.error) throw result.error;
      setData(report.parse(result.data));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
      setFingerprint("");
      setConfirm(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-4 text-sm" aria-label="Carina 房仲審核授權">
      <h3 className="text-lg font-semibold">Carina · 房仲審核</h3>
      <p>
        限讀取待審資料、核准、拒絕和退回補件。每次決定都要記錄原因。核准會授予房仲資格，並依名額發放創始優惠。
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} variant="outline" onClick={() => void run("status")}>
          查詢授權與紀錄
        </Button>
        <Button
          type="button"
          disabled={busy}
          variant="destructive"
          onClick={() => void run("revoke")}
        >
          立即撤銷授權
        </Button>
      </div>
      {busy && <p role="status">正在確認授權…</p>}
      {error && (
        <p role="alert">未能確認結果。請檢查 MFA 與連線後重查，已使用的指紋不能再次授權。</p>
      )}
      {data && (
        <>
          <p role="status">
            {data.expires
              ? "授權到期時間 " + new Date(data.expires).toLocaleString("zh-TW")
              : "目前沒有有效授權"}
          </p>
          <details>
            <summary>最近 10 筆操作</summary>
            {data.events.length === 0 && <p>尚無紀錄</p>}
            {data.events.map((e) => (
              <p className="my-2 break-all" key={e.id}>
                {new Date(e.occurred_at).toLocaleString("zh-TW")} · {labels[e.action]}{" "}
                {e.application_id} {e.reason}
              </p>
            ))}
          </details>
        </>
      )}
      <details>
        <summary>配對 Dot 安全連接器</summary>
        <p className="my-2">
          只接受你控制的安全連接器產生的配對指紋。尚未連接時請保持停用。切勿貼上密鑰、密碼或他人提供的指紋。
        </p>
        <label>
          配對指紋
          <input
            className="mt-1 block min-h-11 w-full rounded-lg border bg-background px-2"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="carina-sha256:…"
            value={fingerprint}
            disabled={busy}
            onChange={(e) => {
              setFingerprint(e.target.value.trim());
              setConfirm(false);
            }}
          />
        </label>
        {fingerprint && !valid && <p>指紋格式不符，請先確認來源。</p>}
        <label className="my-3 flex gap-2">
          <input
            type="checkbox"
            disabled={!valid || busy}
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
          />
          已核對指紋來源，同意取代舊授權並開放 24 小時
        </label>
        <Button
          type="button"
          disabled={busy || !confirm || !valid}
          onClick={() => void run("authorize")}
        >
          授權 Carina 24 小時
        </Button>
      </details>
    </section>
  );
}
