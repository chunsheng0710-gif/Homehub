import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { listingRef, listingIdFromRef } from "@/lib/listing-reference";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { invalidatePublicListings } from "@/lib/public-cache";
const kinds: Record<string, string> = {
  false: "疑似不實房源",
  copyright: "照片或文案侵權",
  duplicate: "重複刊登",
  identity: "疑似資格冒用",
  sold: "已成交仍刊登",
  other: "其他房源爭議",
  appeal: "刊登封鎖申訴（限本人）",
  service: "客服與服務爭議",
  access: "申請查閱或取得個資副本",
  correct: "申請更正個資",
  delete: "申請刪除帳號與個資",
};
const states: Record<string, string> = {
  open: "已受理",
  create: "送件",
  reply: "已補件",
  ask: "需補件",
  withdraw: "已撤回",
  block: "已下架並封鎖",
  release: "已解除封鎖，須另行刊登",
  close: "已回覆結案",
};
type Ticket = {
  id: string;
  category: string;
  stage: string;
  rev: number;
  lid: string | null;
  history: { stamp: string; note: string; action: string; proof: string | null }[];
};
const field = "block w-full min-w-0 min-h-12 rounded-xl bg-background p-3 text-base border";
async function call(owner: string, op: string, body: Record<string, unknown> = {}) {
  const db: SupabaseClient = supabase;
  const { data, error } = await db
    .rpc("av_trust_case", { _owner: owner, _op: op, _body: body })
    .abortSignal(AbortSignal.timeout(18000));
  if (error || data == null) throw Error(error?.message);
  return data;
}
export function CaseNotice({ owner }: { owner: string }) {
  const [count, set] = useState(0);
  useEffect(() => {
    let active = true;
    void call(owner, "summary")
      .then((x) => {
        if (active && x.enabled) set(x.waiting);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [owner]);
  return (
    <a className="block underline py-3 text-sm" href="/trust#cases">
      客服、檢舉與個資申請{count > 0 ? " · " + count + " 件待補" : ""}
    </a>
  );
}
export function CaseDesk({ owner, staff = false }: { owner: string; staff?: boolean }) {
  const [rows, list] = useState<Ticket[]>(),
    [busy, wait] = useState(false),
    [msg, say] = useState(""),
    [page, setPage] = useState(0),
    [all, toggle] = useState(false);
  const [kind, select] = useState("false"),
    [ref, fill] = useState(""),
    [enabled, pref] = useState<boolean>(),
    [generation, refresh] = useState(0);
  const query = useQueryClient();
  useEffect(() => {
    if (staff) return;
    const v = new URL(location.href).searchParams.get("ref") ?? "";
    if (listingIdFromRef(v)) fill(v);
    let active = true;
    void call(owner, "summary")
      .then((x) => {
        if (active) pref(x.enabled);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [owner, staff]);
  const linked = !["service", "access", "correct", "delete"].includes(kind);
  async function perform(op: string, body: Record<string, unknown> = {}, next = 0, include = all) {
    if (busy) return;
    wait(true);
    say("");
    try {
      if (op === "list") {
        const result = await call(owner, staff ? "inbox" : "mine", { page: next, all: include });
        list(result);
        toggle(include);
        setPage(next);
        return;
      }
      if (op === "prefs") {
        pref((await call(owner, op, body)).enabled);
        say("站內提醒已更新。");
        return;
      }
      if (op === "export") {
        if (!window.confirm("下載檔案含私人資料，登出不會移除。請勿在共用裝置下載。")) return;
        const result = await call(owner, op);
        const link = document.createElement("a");
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
        );
        link.href = url;
        link.download = "arelvoni-private.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      const res = await call(owner, op, body);
      list(undefined);
      refresh((n) => n + 1);
      say("已記錄 · 案號 " + res.id + "。請重新讀取案件查看進度。");
      if (op === "block" || op === "release") void invalidatePublicListings(query);
    } catch (e) {
      if (staff) list(undefined);
      say(
        e instanceof Error && e.message === "Limit"
          ? "已有同類案件處理中，或已達 24 小時 8 件上限。"
          : "未確認完成。請重讀案件，再確認登入、權限、物件狀態與欄位，避免重複送件。",
      );
    } finally {
      wait(false);
    }
  }
  function send(form: HTMLFormElement, ticket?: Ticket) {
    const d = new FormData(form),
      op = String(d.get("op") ?? "create"),
      note = String(d.get("note")).trim(),
      proof = String(d.get("proof") ?? "").trim();
    const lid = linked ? listingIdFromRef(ref) : null;
    if (!ticket && linked && !lid) return say("請填入完整 AV 物件編號。");
    if (
      note.length < 5 ||
      !/[一-鿿A-Za-z]/u.test(note) ||
      /https?:|www\.|@|[0-9]{8}/i.test(note + " " + proof)
    )
      return say("請輸入至少 5 字，移除網址、電話、電子郵件與長串數字。");
    const confirm = ["block", "release"].includes(op);
    if (
      confirm &&
      !window.confirm(
        (op === "block" ? "確認已查證，強制下架並封鎖" : "確認申訴成立，解除封鎖但保持下架") +
          " " +
          listingRef(ticket?.lid ?? "") +
          "？",
      )
    )
      return;
    void perform(
      op,
      ticket
        ? { id: ticket.id, rev: ticket.rev, note, proof, confirm }
        : { category: kind, lid, note, proof },
    );
  }
  const notes = (
    <>
      <label>
        原因與希望處理方式
        <textarea name="note" required className={field} minLength={5} maxLength={700} rows={3} />
      </label>
      <label>
        合法佐證說明（選填）
        <input
          name="proof"
          maxLength={250}
          className={field}
          placeholder="如原作日期、授權範圍、爭議位置"
        />
      </label>
    </>
  );
  return (
    <div className="grid min-w-0 gap-4 text-sm leading-6 [overflow-wrap:anywhere]">
      <p>
        請勿填寫聯絡資料、門牌、證件、帳密、外部連結或契約全文。不接受附件。
        {staff
          ? "回覆會提供送件人，請勿揭露第三人資料。"
          : "案件由送件帳號與創辦人查閱。請如實提供有權使用的資料，送件不會自動下架。每 24 小時最多 8 件。"}
      </p>
      {!staff && (
        <>
          <form
            key={generation}
            onSubmit={(e) => {
              e.preventDefault();
              send(e.currentTarget);
            }}
          >
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              <label>
                服務類別
                <select className={field} value={kind} onChange={(e) => select(e.target.value)}>
                  {Object.entries(kinds).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {linked ? (
                <label>
                  物件編號
                  <input
                    value={ref}
                    onChange={(e) => fill(e.target.value)}
                    className={field}
                    required
                    placeholder="AV-…"
                  />
                </label>
              ) : (
                <p>帳號操作需另行核對本人身分。送出申請不會立即變更或刪除資料。</p>
              )}
              {notes}
              <Button type="submit">送出案件</Button>
            </fieldset>
          </form>
          <details className="rounded-2xl border p-4">
            <summary className="cursor-pointer font-semibold">個人資料下載與提醒偏好</summary>
            <p className="py-3">
              下載基本資料、儲存搜尋，以及目前可公開的收藏與瀏覽編號。其他副本、更正或刪除請由服務類別提出。此處僅控制會員中心案件補件提示，不影響案件紀錄。
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void perform("export")}>
                下載本人資料
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void perform("prefs", { enabled: !enabled })}
              >
                {enabled ? "關閉補件提醒" : "開啟補件提醒"}
              </Button>
            </div>
          </details>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void perform("list", {}, 0, false)}>
          {staff ? "讀取待辦案件" : "讀取我的案件"}
        </Button>
        {staff && (
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => void perform("list", {}, 0, true)}
          >
            含已結案件
          </Button>
        )}
      </div>
      <p role="status">{busy ? "正在核對權限與資料…" : msg}</p>
      {rows?.length === 0 && <p>此頁沒有案件。</p>}
      {rows?.map((x) => (
        <article className="min-w-0 rounded-2xl bg-secondary p-4" key={x.id + x.rev}>
          <h3 className="font-semibold">
            {kinds[x.category]} · {states[x.stage]}
          </h3>
          <p>案號 {x.id}</p>
          {x.lid && <p>{listingRef(x.lid)}</p>}
          {x.history.map((n, i) => (
            <div className="border-t py-3 my-2" key={i}>
              <b>{states[n.action]}</b> ·{" "}
              {new Date(n.stamp).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}
              <p className="whitespace-pre-wrap">{n.note}</p>
              {n.proof && <p>佐證說明 · {n.proof}</p>}
            </div>
          ))}
          {["open", "ask", "reply"].includes(x.stage) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(e.currentTarget, x);
              }}
            >
              <fieldset className="grid gap-3 min-w-0" disabled={busy}>
                <label>
                  處理方式
                  <select name="op" required className={field}>
                    <option value="">請選擇</option>
                    {staff ? (
                      <>
                        {x.stage !== "ask" && x.rev < 17 && <option value="ask">要求補件</option>}
                        <option value="close">回覆並結案</option>
                        {x.lid &&
                          (x.category === "appeal" ? (
                            <option value="release">解除封鎖，保持下架</option>
                          ) : (
                            <option value="block">確認下架並封鎖</option>
                          ))}
                      </>
                    ) : (
                      <>
                        {x.stage === "ask" && <option value="reply">補充資料</option>}
                        <option value="withdraw">撤回案件</option>
                      </>
                    )}
                  </select>
                </label>
                {notes}
                <Button type="submit">確認送出處理紀錄</Button>
              </fieldset>
            </form>
          )}
        </article>
      ))}
      {rows && (
        <div className="flex gap-2">
          <Button disabled={busy || !page} onClick={() => void perform("list", {}, page - 1)}>
            上一頁
          </Button>
          <Button
            disabled={busy || rows.length < 10}
            onClick={() => void perform("list", {}, page + 1)}
          >
            下一頁
          </Button>
        </div>
      )}
    </div>
  );
}
