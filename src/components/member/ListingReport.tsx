import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { reportCategoryNames, reportCreate, reportSubjectNames } from "@/lib/reports";
import { createReport } from "@/lib/reports.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";

export function ListingReport({ listingId }: { listingId: string }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user) {
    return (
      <Link to="/auth" className="text-sm underline">
        登入後檢舉物件或房仲
      </Link>
    );
  }
  return <ReportForm key={user.id + listingId} userId={user.id} listingId={listingId} />;
}

function ReportForm({ userId, listingId }: { userId: string; listingId: string }) {
  const client = useQueryClient();
  const [subject, setSubject] = useState("listing");
  const [category, setCategory] = useState("misleading");
  const [detail, setDetail] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"sent" | "error" | null>(null);
  const input = reportCreate.safeParse({
    expectedOwner: userId,
    listingId,
    subject,
    category,
    detail,
  });

  async function submit() {
    if (!input.success || !confirmed || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const response = await createReport({ data: input.data });
      assertSessionOwner(userId, response.ownerId);
      setDetail("");
      setConfirmed(false);
      setResult("sent");
      await client.invalidateQueries({ queryKey: privateQueryKey("reports", userId) });
    } catch {
      setResult("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="space-y-3 rounded-xl border p-4">
      <summary className="cursor-pointer font-semibold">檢舉物件或房仲</summary>
      <section aria-label="檢舉表單" className="space-y-3">
        <p className="text-sm text-muted-foreground">
          僅平台受理人員可查看案件，請勿提供身分證或付款資訊。每日最多10筆。
        </p>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className="block text-sm">
            檢舉對象
            <select
              className="mt-1 w-full rounded border bg-background p-2"
              value={subject}
              disabled={busy}
              onChange={(event) => {
                setSubject(event.target.value);
                setConfirmed(false);
              }}
            >
              {Object.entries(reportSubjectNames).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            檢舉類型
            <select
              className="mt-1 w-full rounded border bg-background p-2"
              value={category}
              disabled={busy}
              onChange={(event) => {
                setCategory(event.target.value);
                setConfirmed(false);
              }}
            >
              {Object.entries(reportCategoryNames).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            檢舉詳細內容
            <textarea
              className="mt-1 w-full rounded border bg-background p-2"
              value={detail}
              maxLength={1000}
              disabled={busy}
              onChange={(event) => {
                setDetail(event.target.value);
                setConfirmed(false);
              }}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            確認內容屬實並同意平台受理。
          </label>
          <Button type="submit" disabled={!input.success || !confirmed || busy}>
            提交檢舉
          </Button>
        </form>
        {result === "sent" && <p role="status">檢舉已提交，請至會員中心追蹤。</p>}
        {result === "error" && <p role="alert">無法提交，請確認案件資格與檢舉額度。</p>}
      </section>
    </details>
  );
}
