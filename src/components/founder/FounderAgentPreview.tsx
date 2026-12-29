import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ListingEditorPreview } from "@/components/agent/ListingEditor";
import { AgentProWorkspacePreview } from "@/components/agent/AgentProWorkspace";
import { MOBILE_PHOTO_ACCEPT } from "@/lib/listing-photo";

const filters = ["全部", "草稿", "已上架", "已下架"] as const;

/** Mounted only after FounderHQ verifies the signed-in owner and server-side MFA access. */
export function FounderAgentPreview({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="av-surface space-y-3 p-5">
      <h2 className="text-xl font-semibold text-primary">創辦人專屬房仲預覽</h2>
      <p className="text-sm text-muted-foreground">
        僅供查看介面，不是房仲資格，不占用創始房仲名額，也不會建立正式資料。
      </p>
      <Button variant="outline" onClick={() => setOpen(!open)}>
        {open ? "關閉房仲預覽" : "開啟房仲預覽"}
      </Button>
      {open && <PreviewDashboard key={userId} userId={userId} />}
    </section>
  );
}

function PreviewDashboard({ userId }: { userId: string }) {
  const [showPro, setShowPro] = useState(false);
  const [editor, setEditor] = useState<"new" | "edit" | null>(null);
  const [photos, setPhotos] = useState(false);
  const [filter, setFilter] = useState<(typeof filters)[number]>("全部");
  return (
    <section aria-label="房仲預覽介面" className="min-w-0 space-y-6">
      <p className="rounded-lg border p-3 text-sm font-medium">
        預覽模式・所有示例僅存在畫面中；禁止正式儲存、上架、照片上傳及名片公開。
      </p>
      <h3 className="text-2xl font-semibold text-primary">房仲物件管理</h3>
      <div className="av-action-row">
        <Button variant="outline" onClick={() => setShowPro(!showPro)}>
          {showPro ? "關閉 Agent Pro 預覽" : "開啟 Agent Pro 預覽"}
        </Button>
        {!editor && <Button onClick={() => setEditor("new")}>新增物件（預覽）</Button>}
      </div>
      {showPro && <AgentProWorkspacePreview userId={userId} />}
      {editor && (
        <ListingEditorPreview
          key={editor}
          userId={userId}
          editing={editor === "edit"}
          onClose={() => setEditor(null)}
        />
      )}
      {photos && (
        <section className="space-y-3 rounded-xl border p-4">
          <Button variant="outline" onClick={() => setPhotos(false)}>
            關閉照片管理
          </Button>
          <h3 className="font-bold">物件照片（0/30）</h3>
          <p className="text-sm">第一張為封面。正式照片上傳仍受雙重安全鎖限制。</p>
          <label className="block">
            照片上傳（預覽停用）
            <input
              className="block w-full min-w-0 max-w-full"
              type="file"
              accept={MOBILE_PHOTO_ACCEPT}
              disabled
            />
          </label>
        </section>
      )}
      <div className="grid grid-cols-2 gap-3">
        {filters.map((label, index) => (
          <div key={label} className="av-metric p-4">
            <p className="text-sm text-muted-foreground">{label}（示意）</p>
            <p className="text-3xl font-semibold text-primary">{index < 2 ? 1 : 0}</p>
          </div>
        ))}
      </div>
      <section className="av-surface space-y-2 p-5">
        <h3 className="text-lg font-semibold">刊登額度</h3>
        <p>已上架 0 件｜可用額度 0 件｜剩餘 0 件</p>
        <p className="text-sm text-muted-foreground">預覽不取得刊登額度，也不消耗優惠名額。</p>
      </section>
      <div className="flex flex-wrap gap-2" aria-label="物件狀態（預覽）">
        {filters.map((label) => (
          <Button
            key={label}
            variant={filter === label ? "default" : "outline"}
            aria-pressed={filter === label}
            onClick={() => setFilter(label)}
          >
            {label}
          </Button>
        ))}
      </div>
      {filter === "全部" || filter === "草稿" ? (
        <article className="av-surface space-y-2 p-5">
          <h3 className="break-words font-semibold text-primary">【預覽示意】住宅草稿</h3>
          <p>買賣｜草稿｜NT$ 10,000,000｜30 坪</p>
          <Button variant="outline" onClick={() => setPhotos(true)}>
            管理照片（預覽）
          </Button>
          <Button variant="outline" onClick={() => setEditor("edit")}>
            編輯物件（預覽）
          </Button>
          <Button disabled>上架（預覽停用）</Button>
        </article>
      ) : (
        <p>目前沒有符合條件的示意物件。</p>
      )}
      <div className="flex items-center justify-between">
        <Button variant="outline" disabled>
          上一頁
        </Button>
        <span>第 1 頁</span>
        <Button variant="outline" disabled>
          下一頁
        </Button>
      </div>
    </section>
  );
}
