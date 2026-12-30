import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { checkPhotoSystem } from "@/lib/photo-health.functions";
const messages: Record<string, string> = {
  runtime: "圖片處理服務尚未就緒",
  authorization: "伺服器認證或儲存區存取失敗",
  storage: "私人儲存區安全設定不符",
  listing: "物件非可編輯狀態或房仲權限已變更",
  database: "資料庫未確認照片權限",
  capacity: "記憶體安全預留不足，尚未寫入",
  busy: "轉檔等候席已滿",
  queue_timeout: "等候轉檔逾時，尚未寫入",
  decode_timeout: "轉檔超時，程序已停止",
  accounting: "無法讀取主機記憶體計數器，已停止轉檔",
  processing: "圖片轉檔失敗",
  write: "寫入失敗",
  read: "讀回驗證失敗",
  cleanup: "無法確認測試檔已清除，請檢查私人儲存區",
  cooldown: "請等 30 秒再測試",
  ok: "通過，主圖和縮圖已寫入、讀回比對並刪除。",
  upload: "房仲上傳未完成",
  draft: "草稿儲存失敗",
  publish: "刊登狀態變更失敗",
};
export function FounderStorage({ userId }: { userId: string }) {
  useEffect(() => {
    if (window.location.hash === "#founder-photo-check")
      document.getElementById("founder-photo-check")?.scrollIntoView();
  }, []);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkPhotoSystem>> | null>(null);
  const [error, setError] = useState(false);
  async function run(test: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setResult(null);
    setError(false);
    try {
      const r = await checkPhotoSystem({ data: { expectedOwner: userId, test } });
      if (r.owner !== userId) throw new Error();
      setResult(r);
    } catch {
      setError(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl bg-secondary p-4 space-y-3" aria-label="創辦人照片診斷">
      <h3 className="font-bold">私人儲存測試</h3>
      <p className="text-sm">
        用系統測試圖驗證轉檔和私人儲存。不建立物件、不占名額，無須房仲資格。房仲本人與草稿權限仍須另行確認。
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void run(true)}>
          測試照片上傳
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void run(false)}>
          查看最近異常
        </Button>
      </div>
      {busy && <p role="status">正在檢查…</p>}
      {error && <p role="alert">請確認連線與創辦人雙重驗證。</p>}
      {result && (
        <>
          <p role={result.status === "ok" || result.status === "idle" ? "status" : "alert"}>
            {messages[result.status]}
          </p>
          <p className="text-sm">
            本次啟動後房仲照片處理 · 已確認 {result.counts.ok} / {result.counts.total} 次{" "}
            {result.counts.total
              ? "（" + Math.round((100 * result.counts.ok) / result.counts.total) + "%）"
              : "（尚無樣本）"}{" "}
            {result.counts.total > 0 && (
              <span className="block font-semibold">
                未確認成功 {result.counts.total - result.counts.ok} 次（
                {(((result.counts.total - result.counts.ok) * 100) / result.counts.total).toFixed(
                  1,
                )}
                %）
              </span>
            )}
            主機程序使用 {result.counts.memory} MiB
          </p>
          <p className="text-xs">
            本次伺服器啟動後最近 12 筆異常，重啟即清除。不含相片、地址或帳號。
          </p>
          {!result.events.length && <p>目前無異常紀錄</p>}
          {result.events.map((e, i) => (
            <p key={i} className="text-sm">
              {new Date(e.at).toLocaleString("zh-TW")} · {messages[e.stage]}
            </p>
          ))}
        </>
      )}
    </section>
  );
}
