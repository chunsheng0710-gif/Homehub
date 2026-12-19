import { Info } from "lucide-react";

export function SampleDisclaimer() {
  return (
    <div className="bg-sky-soft text-primary">
      <p className="mx-auto flex max-w-6xl items-start gap-2 px-5 py-2 text-xs leading-relaxed">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        <span>
          本網站仍在開發驗收中，尚未正式營運。公開物件以資料庫資格為準，測試環境使用合成資料；照片上傳尚未開放。物件詢問需登入並同意提供內容。
        </span>
      </p>
    </div>
  );
}
