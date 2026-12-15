import type { QuotaPreview } from "@/lib/subscriptions";

export function SubscriptionSummary({ row }: { row: QuotaPreview }) {
  return (
    <div className="min-w-0 space-y-2 rounded-lg border p-3 text-sm">
      <p className="font-semibold">{row.status === "draft" ? "未啟用草稿" : "已取消草稿"}</p>
      <p>
        價格版本 V{row.priceVersion} · NT$ {row.priceTwd.toLocaleString()}
      </p>
      <p>預定開始：{new Date(row.startsAt).toLocaleString("zh-TW")}</p>
      <p>
        預定到期：{new Date(row.endsAt).toLocaleString("zh-TW")}（{row.durationDays}天）
      </p>
      <p>目前刊登狀態物件：{row.publishedCount}件</p>
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-md border p-2">
          <dt>現有刊登權限</dt>
          <dd className="font-bold">{row.actualQuota}件</dd>
          <dd>剩餘 {row.actualRemaining}件</dd>
        </div>
        <div className="rounded-md border p-2">
          <dt>草稿額度試算</dt>
          <dd className="font-bold">{row.draftQuota}件</dd>
          <dd>假設剩餘 {row.draftRemaining}件</dd>
        </div>
      </dl>
      <p className="text-muted-foreground">草稿不授予刊登權限，也不會產生扣款。</p>
    </div>
  );
}
