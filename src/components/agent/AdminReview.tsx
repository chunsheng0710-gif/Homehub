import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { getAdminReviewQueue, reviewQualification } from "@/lib/agent.functions";
import { reviewSchema } from "@/lib/agent-validation";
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
  const [busy, setBusy] = useState(false);
  if (query.isPending) return <p>載入審核後台…</p>;
  if (query.isError) return <p role="alert">無法讀取後台或權限不足。</p>;
  if (founderMode && !canDisplayPublicData(query)) return <p>重新確認審核權限中…</p>;
  const { applications, benefits, reviews } = query.data;

  async function review(event: FormEvent<HTMLFormElement>, applicationId: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = reviewSchema.safeParse({
      applicationId,
      status: form.get("status"),
      note: form.get("note"),
    });
    if (!parsed.success) {
      toast.error("請選擇審核結果，拒絕或補件須填原因");
      return;
    }
    setBusy(true);
    try {
      await reviewQualification({ data: parsed.data });
      await client.invalidateQueries({ queryKey: privateQueryKey("admin-review", userId) });
      toast.success("審核完成");
    } catch {
      toast.error("審核失敗，請重新整理並確認權限與狀態");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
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
        <article key={a.id} className="av-review-row space-y-2 p-4 text-sm">
          <h3 className="font-semibold">
            {a.brokerage_name ?? "資料未齊"}｜{a.status}
          </h3>
          <p className="break-all">會員：{a.user_id}</p>
          <p>分店：{a.branch_name}</p>
          <p>許可字號：{a.brokerage_license_number}</p>
          <p>
            證照：{a.credential_type} {a.credential_number}
          </p>
          <p className="break-all">
            聯絡：{a.contact_email} {a.contact_phone}
          </p>
          {a.status === "pending" && a.user_id === userId && (
            <p className="av-status-note">這是你本人的申請，依安全規則不可自行審核。</p>
          )}
          {a.status === "pending" && a.user_id !== userId && (
            <form className="grid gap-2" onSubmit={(event) => void review(event, a.id)}>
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
