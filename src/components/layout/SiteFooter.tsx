import { AnonymousUsage } from "./AnonymousUsage";
import { RightsHelp } from "./RightsHelp";
import { Logo } from "./Logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-secondary/70 pb-24 md:pb-0">
      <div className="mx-auto max-w-6xl space-y-4 px-5 py-10">
        <Logo />
        <nav aria-label="延伸工具" className="flex flex-wrap gap-4">
          <a className="py-3 underline" href="/owner-tools">
            屋主準備中心
          </a>
          <a className="py-3 underline" href="/market-report">
            區域行情報告
          </a>
        </nav>
        <RightsHelp />
        <AnonymousUsage />
        <a
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
          href="/market-report"
        >
          全台區域成交行情與官方資料
        </a>
        <details className="av-install max-w-xl rounded-2xl border bg-background px-4">
          <summary className="flex min-h-14 cursor-pointer items-center gap-3 font-semibold text-primary">
            <img src="/app-180.png" alt="" width="32" height="32" className="rounded-lg" />
            將寓序里加入主畫面
            <span className="ml-auto" aria-hidden="true">
              ＋
            </span>
          </summary>
          <div className="space-y-2 pb-4 text-sm leading-relaxed">
            <p>
              iPhone：用 Safari 開啟本站，點「分享」→「加入主畫面」，開啟「作為網頁 App
              打開」（若有顯示），再點「加入」。
            </p>
            <p>Android：使用 Chrome 的選單，選擇「加到主畫面」或「安裝應用程式」。</p>
            <p>房源與會員功能需要網路連線。</p>
          </div>
        </details>
        <p className="max-w-xl text-sm text-muted-foreground">
          ARELVONI 寓序里，從台中出發的找房平台。協助買方、租客、屋主與經紀人更輕鬆地找到彼此。
        </p>
        <p className="text-xs text-muted-foreground">
          © 2026 ARELVONI 寓序里・公開測試準備中。公開物件以平台上架狀態為準，示意圖非實際房屋資訊。
        </p>
      </div>
    </footer>
  );
}
