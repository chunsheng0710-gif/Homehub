import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { getAgentProgress, submitQualification } from "@/lib/agent.functions";
import { qualificationSchema, type Qualification } from "@/lib/agent-validation";

const fields: { key: keyof Qualification; label: string; max: number }[] = [
  { key: "brokerage_name", label: "仲介公司名稱", max: 100 },
  { key: "branch_name", label: "分店名稱", max: 100 },
  { key: "company_tax_id", label: "公司統編", max: 8 },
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

export function AgentQualification({ userId, email }: { userId: string; email?: string | null }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: privateQueryKey("agent-progress", userId),
    queryFn: async () => {
      const data = await getAgentProgress();
      assertSessionOwner(userId, data.ownerId);
      return data;
    },
  });
  const [method, chooseMethod] = useState<string>();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  if (query.isPending) return <p>載入申請資料中…</p>;
  if (!query.data) return <p role="alert">無法讀取申請資料，請重新整理。</p>;
  const { application, benefit, reviews } = query.data;
  const tax = (method ?? (application?.company_tax_id ? "tax" : "permit")) === "tax";
  const canSubmit =
    !application || application.status === "needs_revision" || application.status === "rejected";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || query.isError) return;
    const form = new FormData(event.currentTarget);
    const parsed = qualificationSchema.safeParse({
      brokerage_license_number: "",
      company_tax_id: "",
      ...Object.fromEntries(form),
    });
    if (!parsed.success) {
      toast.error(
        parsed.error.issues.find((i) => i.path[0] === "brokerage_license_number")?.message ??
          "請填完整資料，統編限 8 位數，與經紀業許可字號擇一填寫。",
      );
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      await submitQualification({ data: parsed.data });
      await client.invalidateQueries({ queryKey: privateQueryKey("agent-progress", userId) });
      await client.invalidateQueries({ queryKey: privateQueryKey("account", userId) });
      toast.success("資格申請已送出");
    } catch {
      toast.error("送出失敗，請重新整理並確認申請狀態");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 space-y-5">
      {query.isError && (
        <p role="alert">
          連線中斷，已保留本頁輸入。
          <button type="button" className="min-h-11 underline" onClick={() => void query.refetch()}>
            重新確認資格
          </button>
        </p>
      )}
      {application && <p role="status">申請狀態：{statusNames[application.status]}</p>}
      {application &&
        application.status !== "approved" &&
        reviews.some((r) => r.from_status === "approved") && (
          <p className="rounded-xl bg-secondary p-3 text-sm">
            補正期間暫停公開、刊登與分享。原物件和照片已保留，重新核准後仍須逐件確認廣告署名。
          </p>
        )}
      {canSubmit && (
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
          <p className="text-sm sm:col-span-2">
            仲介公司名稱請填登記全名，分店另填。公司統編或經紀業許可字號擇一填寫。證照字號請填本人證明上的完整字號。
          </p>
          {application && reviews[0]?.note && (
            <p className="sm:col-span-2 break-words">上次審核意見：{reviews[0].note}</p>
          )}
          <label className="grid gap-1 text-sm sm:col-span-2">
            公司識別方式
            <select
              className="rounded-xl border bg-background p-3 text-base"
              value={tax ? "tax" : "permit"}
              onChange={(e) => chooseMethod(e.target.value)}
            >
              <option value="permit">經紀業許可字號</option>
              <option value="tax">統一編號（8 位數）</option>
            </select>
          </label>
          {fields.map(({ key, label, max }) =>
            key === "credential_type" ? (
              <label key={key} className="grid gap-1 text-sm">
                {label}
                <select
                  name={key}
                  required
                  defaultValue={application?.credential_type ?? ""}
                  className="min-h-11 rounded-lg border bg-background px-3 text-base"
                >
                  <option disabled value="">
                    請選擇
                  </option>
                  {[
                    ...new Set(["不動產經紀營業員", "不動產經紀人", application?.credential_type]),
                  ].map((v) => v && <option key={v}>{v}</option>)}
                </select>
              </label>
            ) : (
              <label
                key={key}
                style={
                  (key === "company_tax_id" && !tax) || (key === "brokerage_license_number" && tax)
                    ? { display: "none" }
                    : undefined
                }
                className="grid min-w-0 gap-1 text-sm"
              >
                {label}
                <input
                  name={key}
                  required
                  disabled={
                    (key === "company_tax_id" && !tax) ||
                    (key === "brokerage_license_number" && tax)
                  }
                  inputMode={key === "company_tax_id" ? "numeric" : undefined}
                  placeholder={
                    key === "company_tax_id"
                      ? "8 位數字，例如 01234567"
                      : key === "brokerage_license_number"
                        ? "照抄許可文件完整文號，勿填統編"
                        : key === "credential_number"
                          ? "請填證書完整字號"
                          : undefined
                  }
                  maxLength={max}
                  type={
                    key === "contact_email" ? "email" : key === "contact_phone" ? "tel" : "text"
                  }
                  defaultValue={
                    application?.[key] || (key === "contact_email" ? (email ?? "") : "")
                  }
                  className="w-full min-w-0 text-base min-h-11 rounded-lg border border-border bg-background px-3"
                />
              </label>
            ),
          )}
          <Button disabled={busy || query.isError} type="submit" className="sm:col-span-2">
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
