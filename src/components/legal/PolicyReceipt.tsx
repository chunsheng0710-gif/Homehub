import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

const version = "beta-draft-2026-12-20-v0.1";

export function PolicyReceipt({ userId }: { userId: string }) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState(false);

  async function record() {
    if (!checked || busy) return;
    setBusy(true);
    setError(false);
    setReceipt("");
    try {
      const session = await supabase.auth.getUser();
      if (session.error || session.data.user?.id !== userId) throw new Error("Session changed");
      const result = await supabase.rpc("acknowledge_beta_draft", {
        _expected: userId,
        _version: version,
      });
      if (result.error || !result.data) throw new Error("Receipt unavailable");
      const saved = await supabase
        .from("policy_acknowledgements")
        .select("user_id,policy_version,document_revision,acknowledged_at")
        .eq("user_id", userId)
        .eq("policy_version", version)
        .single();
      if (saved.error || saved.data.user_id !== userId) throw new Error("Receipt unavailable");
      setReceipt(saved.data.acknowledged_at);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 space-y-3 rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold">政策草案閱讀紀錄</h2>
      <p className="text-sm">
        版本 {version}。僅供測試，不是正式契約或行銷同意。
        <Link to="/privacy" className="ml-1 underline">
          個資告知
        </Link>
        <Link to="/terms" className="ml-2 underline">
          服務條款
        </Link>
      </p>
      <label className="flex min-h-11 items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={checked}
          disabled={busy}
          onChange={(event) => setChecked(event.target.checked)}
        />
        我已閱讀本版草案並確認記錄
      </label>
      <Button disabled={!checked || busy} onClick={() => void record()}>
        記錄草案閱讀確認
      </Button>
      {receipt && <p role="status">已記錄：{new Date(receipt).toLocaleString("zh-TW")}</p>}
      {error && <p role="alert">無法記錄，請確認登入狀態後重試。</p>}
    </section>
  );
}
