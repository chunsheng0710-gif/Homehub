import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  reportCategoryNames,
  reportReview,
  reportStatus,
  reportStatusNames,
  reportSubjectNames,
  reportTransitions,
  type ReportStatus,
} from "@/lib/reports";
import { getFounderReports, reviewReport } from "@/lib/reports.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

export function FounderReports({ userId }: { userId: string }) {
  const [status, setStatus] = useState<ReportStatus>("open");
  const key = privateQueryKey("founder-reports", userId);
  const query = useQuery({
    ...publicFreshness,
    queryKey: [...key, status],
    queryFn: () => getFounderReports({ data: { expectedOwner: userId, status } }),
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;

  return (
    <section aria-label="創辦人檢舉後台" className="mt-6 min-w-0 space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">創辦人檢舉後台</h2>
      <p className="text-sm text-muted-foreground">各狀態最多50筆。案件處理不會自動下架或停權。</p>
      <label className="block text-sm">
        檢舉案件狀態
        <select
          className="mt-1 w-full rounded border bg-background p-2"
          value={status}
          onChange={(event) => {
            const parsed = reportStatus.safeParse(event.target.value);
            if (parsed.success) setStatus(parsed.data);
          }}
        >
          {Object.entries(reportStatusNames).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {query.isError && <p role="alert">無法讀取檢舉後台。</p>}
      {!query.isError && !data && <p role="status">正在確認檢舉案件…</p>}
      {data && data.reports.length === 0 && <p>此狀態沒有案件</p>}
      {data?.reports.map((report) => (
        <article key={report.id} className="space-y-2 break-words rounded-lg border p-3 text-sm">
          <p className="font-semibold">{reportStatusNames[report.status]}</p>
          <p>
            {[reportSubjectNames[report.subject], reportCategoryNames[report.category]].join("・")}
          </p>
          <p className="break-all">物件 UUID：{report.listing_id}</p>
          <p className="whitespace-pre-wrap">{report.detail}</p>
          <p>{report.created_at}</p>
          <ReportReviewControl userId={userId} reportId={report.id} status={report.status} />
          <h3 className="font-medium">近期受理紀錄</h3>
          {report.audit.map((entry) => (
            <div key={entry.id} className="space-y-1 rounded border p-2">
              <p>{reportStatusNames[entry.to_status]}</p>
              <p>處理原因：{entry.reason}</p>
              <p className="break-all">操作者：{entry.actor_id}</p>
              <p>{entry.created_at}</p>
            </div>
          ))}
        </article>
      ))}
    </section>
  );
}

function ReportReviewControl({
  userId,
  reportId,
  status,
}: {
  userId: string;
  reportId: string;
  status: ReportStatus;
}) {
  const client = useQueryClient();
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const allowed = reportTransitions(status);
  const input = reportReview.safeParse({
    expectedOwner: userId,
    reportId,
    from: status,
    to,
    reason,
  });

  async function submit() {
    if (!input.success || !allowed.includes(input.data.to) || !confirmed || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await reviewReport({ data: input.data });
      assertSessionOwner(userId, response.ownerId);
    } catch {
      setFailed(true);
    } finally {
      setConfirmed(false);
      await client.invalidateQueries({ queryKey: privateQueryKey("founder-reports", userId) });
      await client.invalidateQueries({ queryKey: privateQueryKey("reports", userId) });
      setBusy(false);
    }
  }

  if (!allowed.length) return null;
  return (
    <div className="space-y-2 border-t pt-3">
      <label className="block">
        案件處理結果
        <select
          className="mt-1 w-full rounded border bg-background p-2"
          value={to}
          disabled={busy}
          onChange={(event) => {
            setTo(event.target.value);
            setConfirmed(false);
          }}
        >
          <option value="">請選擇</option>
          {allowed.map((value) => (
            <option key={value} value={value}>
              {reportStatusNames[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        案件處理原因
        <textarea
          className="mt-1 w-full rounded border bg-background p-2"
          maxLength={500}
          value={reason}
          disabled={busy}
          onChange={(event) => {
            setReason(event.target.value);
            setConfirmed(false);
          }}
        />
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={busy}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        確認案件處理內容
      </label>
      <Button
        variant="outline"
        disabled={!input.success || !confirmed || busy}
        onClick={() => void submit()}
      >
        提交案件處理
      </Button>
      {failed && <p role="alert">處理失敗，請重新確認。</p>}
    </div>
  );
}
