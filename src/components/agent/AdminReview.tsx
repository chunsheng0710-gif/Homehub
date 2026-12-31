import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { getAdminReviewQueue, reviewQualification } from "@/lib/agent.functions";
import { registryReview } from "@/lib/agent-validation";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

export function AdminReview({
  userId,
  founderMode = false,
}: {
  userId: string;
  founderMode?: boolean;
}) {
  const client = useQueryClient();
  const key = privateQueryKey("admin-review", userId);
  const query = useQuery({
    ...(founderMode ? publicFreshness : {}),
    queryKey: [...key, founderMode ? "founder" : "admin"],
    queryFn: async () => {
      const data = await getAdminReviewQueue();
      assertSessionOwner(userId, data.ownerId);
      return data;
    },
  });
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  if (query.isPending) return <p>載入審核後台…</p>;
  if (query.isError) return <p role="alert">無法讀取後台或權限不足。</p>;
  const rechecking =
    founderMode && query.isFetching && query.isFetchedAfterMount && query.isSuccess;
  if (founderMode && !rechecking && !canDisplayPublicData(query)) return <p>重新確認審核權限中…</p>;
  const { applications, benefits, reviews } = query.data;

  async function reopen(
    event: FormEvent<HTMLFormElement>,
    id: string,
    version: string,
    agency: string | null,
  ) {
    event.preventDefault();
    if (!founderMode || lock.current || rechecking) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason) {
      toast.error("請填寫房仲需要修正的項目");
      return;
    }
    if (
      !window.confirm(
        `確認將「${agency || "未填公司名稱"}」退回補正？名下所有物件將暫停公開與廣告分享。重新核准並逐件完成署名查核後才會恢復顯示。`,
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    try {
      const db: SupabaseClient = supabase;
      const { data, error } = await db.rpc("av_reopen_agent", {
        _id: id,
        _version: version,
        _reason: reason,
      });
      if (error || data !== true) throw Error();
      toast.success("已退回補正，房仲可在會員中心修正後重新送審。");
    } catch {
      toast.error("未確認退回結果。請查閱紀錄並確認創辦人雙重驗證與申請狀態。");
    } finally {
      lock.current = false;
      setBusy(false);
      await client.invalidateQueries({ queryKey: key });
    }
  }

  async function review(event: FormEvent<HTMLFormElement>, applicationId: string, version: string) {
    event.preventDefault();
    if (lock.current || rechecking) return;
    const form = new FormData(event.currentTarget);
    const parsed = registryReview.safeParse({
      version,
      business: form.has("business"),
      permit: form.has("permit"),
      credential: form.has("credential"),
      employment: form.has("employment"),
      license: form.get("license"),
      until: form.get("until"),
      evidence: form.get("evidence"),
      applicationId,
      status: form.get("status"),
      note: form.get("note"),
    });
    if (!parsed.success) {
      toast.error("核准須完成四項查核、許可字號、有效期限及查核依據。拒絕或補件須填原因。");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      await reviewQualification({ data: parsed.data });
      await client.invalidateQueries({ queryKey: privateQueryKey("admin-review", userId) });
      toast.success(parsed.data.status === "record" ? "已儲存查核，仍待審核" : "審核完成");
    } catch {
      toast.error("審核失敗，請重新整理並確認權限與狀態");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      style={rechecking ? { visibility: "hidden" } : undefined}
      aria-busy={rechecking}
      className={
        founderMode ? "av-review-embedded mt-4 space-y-4" : "av-surface mt-4 space-y-4 p-4"
      }
    >
      <h2 className="text-xl font-bold">
        {founderMode ? "創辦人｜房仲審核後台" : "管理員｜房仲審核後台"}
      </h2>
      <p>創始房仲名額：{benefits.length} / 30（90 天、15 件）</p>
      {benefits.map((b) => (
        <p key={b.user_id} className="break-all text-sm">
          名額 {b.founding_slot}｜{b.user_id}｜到期{" "}
          {new Date(b.ends_at).toLocaleDateString("zh-TW")}
        </p>
      ))}
      <p className="text-sm">顯示最近 100 筆申請與審核紀錄。</p>
      {applications.length === 0 && <p>目前沒有房仲申請。</p>}
      {applications.map((a) => (
        <article key={a.id + a.updated_at} className="av-review-row space-y-2 p-4 text-sm">
          <h3 className="font-semibold">
            {a.brokerage_name ?? "資料未齊"}｜{a.status}
          </h3>
          <p className="break-all">會員：{a.user_id}</p>
          <p>分店：{a.branch_name}</p>
          <p>
            統編：{a.company_tax_id || "未填"}｜許可字號：{a.brokerage_license_number || "未填"}
          </p>
          <p>
            證照：{a.credential_type} {a.credential_number}
          </p>
          <p className="break-all">
            聯絡：{a.contact_email} {a.contact_phone}
          </p>
          {founderMode && a.status === "approved" && a.user_id !== userId && (
            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer py-2 font-semibold">退回補正</summary>
              <form
                className="grid gap-3"
                onSubmit={(e) => void reopen(e, a.id, a.updated_at, a.brokerage_name)}
              >
                <p>
                  會暫停此房仲所有物件的公開、刊登與分享，保留物件編號、照片及原連結。補正核准後，請至「廣告署名查核與補正」逐件查核。Agent
                  Pro 資格需另行重驗。
                </p>
                <label className="grid gap-1">
                  補正原因（房仲可見，請勿填入私人資料）
                  <textarea
                    name="reason"
                    required
                    maxLength={1000}
                    className="rounded-lg border bg-background p-3 text-base"
                    placeholder="請依登記資料填寫公司全名，並核對證照類別與完整字號。"
                  />
                </label>
                <Button type="submit" disabled={busy || rechecking}>
                  確認退回補正
                </Button>
              </form>
            </details>
          )}
          {a.status === "pending" && a.user_id === userId && (
            <p className="av-status-note">這是你本人的申請，依安全規則不可自行審核。</p>
          )}
          {a.status === "pending" && a.user_id !== userId && (
            <form
              className="grid gap-2 [&_input:focus]:visible [&_textarea:focus]:visible"
              onSubmit={(event) => void review(event, a.id, a.updated_at)}
            >
              <fieldset className="grid min-w-0 gap-2 rounded-xl bg-secondary p-3">
                <legend>官方人工查核</legend>
                <a
                  className="min-h-11 underline"
                  href="https://resim.moi.gov.tw/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  開啟內政部不動產服務業資訊系統
                </a>
                <p>
                  請依公司及證照資料逐項核對。僅有統編時仍須查得許可字號。查無資料請補件，勿將勾選當作自動查證。
                </p>
                {(
                  [
                    ["business", "經紀業登記且可合法執業"],
                    ["permit", "許可字號與公司相符"],
                    ["credential", "證照字號及效期相符"],
                    ["employment", "任職關聯相符"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" name={k} />
                    {label}
                  </label>
                ))}
                <label>
                  官方許可字號
                  <input
                    name="license"
                    className="block w-full min-w-0 rounded-lg bg-background p-2"
                    maxLength={100}
                  />
                </label>
                <label>
                  證照有效期限
                  <input
                    name="until"
                    className="block w-full min-w-0 rounded-lg bg-background p-2"
                    type="date"
                  />
                </label>
                <label>
                  查核依據
                  <textarea
                    name="evidence"
                    className="block w-full rounded-lg bg-background p-2"
                    maxLength={400}
                    placeholder="官方查詢項目、結果與依據，勿填身分證號"
                  />
                </label>
              </fieldset>
              <label>
                審核結果
                <select
                  name="status"
                  required
                  defaultValue=""
                  className="mt-1 block w-full rounded-lg border bg-background px-3"
                >
                  <option value="" disabled>
                    請選擇
                  </option>
                  <option value="record">只儲存查核，保留待審</option>
                  <option value="approved">核准</option>
                  <option value="rejected">拒絕</option>
                  <option value="needs_revision">退回補件</option>
                </select>
              </label>
              <label className="grid">
                原因（拒絕及補件必填）
                <textarea
                  name="note"

                  maxLength={1000}
                  className="mt-1 rounded-lg border bg-background p-3"
                />
              </label>
              <Button disabled={busy} type="submit">
                確認審核
              </Button>
            </form>
          )}
        </article>
      ))}
      <h3 className="font-semibold">近期審核紀錄</h3>
      {reviews.map((r) => (
        <p key={r.id} className="break-all mt-1 rounded-lg border bg-background p-3 text-sm">
          {r.application_id}｜{r.from_status} → {r.to_status}｜{r.note}｜審核者{" "}
          {r.carina_grant_id ? "Carina" : r.reviewer_id}｜
          {new Date(r.created_at).toLocaleString("zh-TW")}
        </p>
      ))}
    </section>
  );
}
