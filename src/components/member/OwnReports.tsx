import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { reportCategoryNames, reportStatusNames, reportSubjectNames } from "@/lib/reports";
import { getOwnReports } from "@/lib/reports.functions";
import { privateQueryKey } from "@/lib/private-cache";
import { canDisplayPublicData, publicFreshness } from "@/lib/public-cache";

export function OwnReports({ userId }: { userId: string }) {
  const query = useQuery({
    ...publicFreshness,
    queryKey: privateQueryKey("reports", userId),
    queryFn: () => getOwnReports({ data: { expectedOwner: userId } }),
  });
  const data = canDisplayPublicData(query) && query.data?.ownerId === userId ? query.data : null;

  return (
    <section aria-label="我的檢舉紀錄" className="mt-6 min-w-0 space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">我的檢舉紀錄</h2>
      <p className="text-sm text-muted-foreground">顯示最近50筆案件。</p>
      <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
        重新整理檢舉
      </Button>
      {query.isError && <p role="alert">無法讀取檢舉紀錄。</p>}
      {!query.isError && !data && <p role="status">正在確認檢舉紀錄…</p>}
      {data && data.reports.length === 0 && <p>目前沒有檢舉案件</p>}
      {data?.reports.map((report) => (
        <article key={report.id} className="space-y-1 break-words rounded-lg border p-3 text-sm">
          <p className="font-semibold">{reportStatusNames[report.status]}</p>
          <p>
            {[reportSubjectNames[report.subject], reportCategoryNames[report.category]].join("・")}
          </p>
          <p className="break-all">物件 UUID：{report.listing_id}</p>
          <p className="whitespace-pre-wrap">{report.detail}</p>
          <p>{report.created_at}</p>
        </article>
      ))}
    </section>
  );
}
