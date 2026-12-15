import { Info } from "lucide-react";

export function SampleDisclaimer() {
  return (
    <div className="bg-sky-soft text-primary">
      <p className="mx-auto flex max-w-6xl items-start gap-2 px-5 py-2 text-xs leading-relaxed">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        <span>
          本網站為開發中示範版本：所有物件、地址、經紀人與電話皆為虛構範例資料，並非真實房屋。會員註冊與登入已開放；收藏、物件聯絡與刊登功能尚未開放。
        </span>
      </p>
    </div>
  );
}
