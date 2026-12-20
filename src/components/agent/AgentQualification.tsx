import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { getAgentProgress, submitQualification } from "@/lib/agent.functions";
import { qualificationSchema, type Qualification } from "@/lib/agent-validation";

const fields: { key: keyof Qualification; label: string; max: number }[] = [
  { key: "brokerage_name", label: "仲介公司名稱", max: 100 },
  { key: "branch_name", label: "分店名稱", max: 100 },
  { key: "brokerage_license_number", label: "仲介業許可字號", max: 50 },
  { key: "credential_type", label: "證照類別", max: 50 },
  { key: "credential_number", label: "證照字號", max: 50 },
  { key: "contact_email", label: "聯絡信箱", max: 255 },
  { key: "contact_phone", label: "聯絡電話", max: 30 },
];

const statusNames = {
  pending: "審核中",
  approved: "已核准",
  rejected: "未核准",
  needs_revision: "待補件",
};

export function AgentQualification({ userId }: { userId: string }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: privateQueryKey("agent-progress", userId),
    queryFn: async () => {
      const data = await getAgentProgress();
      assertSessionOwner(userId, data.ownerId);
      return data;
    },
  });
  const [busy, setBusy] = useState(false);
  if (query.isPending) return <p>載入申請資料中…</p>;
  if (query.isError) return <p role="alert">無法讀取申請資料，請重新整理。</p>;
  const { application, benefit, reviews } = query.data;
  const canSubmit =
    !application || application.status === "needs_revision" || application.status === "rejected";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = qualificationSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) {
      toast.error("請確認所有資格欄位及電子信箱");
      return;
    }
    setBusy(true);
    try {
      await submitQualification({ data: parsed.data });
      await client.invalidateQueries({ queryKey: privateQueryKey("agent-progress", userId) });
      await client.invalidateQueries({ queryKey: privateQueryKey("account", userId) });
      toast.success("資格申請已送出");
    } catch {
      toast.error("送出失敗，請重新整理並確認申請狀態");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 space-y-5">
      {application && <p role="status">申請狀態：{statusNames[application.status]}</p>}
      {canSubmit && (
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
          <p className="text-sm sm:col-span-2">
            申請資料用於資格審核及聯繫；未提供必要資料無法完成審核。
            <Link
              to="/privacy"
              className="ml-1 underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              個資告知（草案）
            </Link>
          </p>
          {fields.map(({ key, label, max }) => (
            <label key={key} className="grid gap-1 text-sm">
              {label}
              <input
                name={key}
                required
                maxLength={max}
                type={key === "contact_email" ? "email" : key === "contact_phone" ? "tel" : "text"}
                defaultValue={application?.[key] ?? ""}
                className="min-h-11 rounded-lg border border-border bg-background px-3"
              />
            </label>
          ))}
          <Button disabled={busy} type="submit" className="sm:col-span-2">
            {busy ? "送出中…" : application ? "補件並重新送審" : "送出資格申請"}
          </Button>
        </form>
      )}
      {benefit && (
        <div className="rounded-lg bg-secondary p-4">
          創始房仲第 {benefit.founding_slot} 名｜免費 {benefit.free_days} 天｜同時刊登上限{" "}
          {benefit.max_concurrent_listings} 件。期限：
          {new Date(benefit.ends_at).toLocaleDateString("zh-TW")}
        </div>
      )}
      <h3 className="font-semibold">審核歷史</h3>
      {reviews.length === 0 && <p className="text-sm">尚無審核紀錄</p>}
      {reviews.map((review) => (
        <div key={review.id} className="rounded-lg border p-3 text-sm">
          {statusNames[review.from_status]} → {statusNames[review.to_status]}
          <p>{review.note}</p>
          <p>{new Date(review.created_at).toLocaleString("zh-TW")}</p>
        </div>
      ))}
    </div>
  );
}
