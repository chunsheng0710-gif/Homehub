import { Info } from "lucide-react";

export function SampleDisclaimer() {
  return (
    <div className="bg-sky-soft text-primary">
      <p className="mx-auto flex max-w-6xl items-start gap-2 px-5 py-2 text-xs leading-relaxed">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        <span>開發驗收中・照片上傳狀態請見房仲後台・詢問須登入並同意</span>
      </p>
    </div>
  );
}
