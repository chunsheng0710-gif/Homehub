import { validPermit, permitHelp } from "@/lib/agency-permit";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { listingIdFromRef, listingRef } from "@/lib/listing-reference";
import { Button } from "@/components/ui/button";
const db: SupabaseClient = supabase;
const labels: Record<string, string> = {
  agency: "經紀業法定名稱",
  branch: "品牌／加盟門市（直營填實際店名）",
  permit: "經紀業許可字號（不可填統編）",
  broker: "負責簽章經紀人姓名",
  cert: "不動產經紀人證書字號",
  brokerEnd: "經紀人證書有效至",
  staff: "實際刊登營業員姓名",
  number: "不動產經紀營業員證明字號",
  staffEnd: "營業員證明有效至",
  mandate: "委託契約私人佐證代碼",
  mandateEnd: "委託有效至",
  signature: "本版廣告稿簽章私人佐證代碼",
  signEnd: "簽章稿授權使用至",
};
const checks: Record<string, string> = {
  agency: "已核對法定名稱、門市、加盟關係、許可字號與執業狀態",
  broker: "已核對簽章經紀人姓名、證書與效期",
  brokerJob: "已核對經紀人任職與簽章指派",
  staff: "已核對實際刊登營業員姓名、證明與效期",
  staffJob: "已核對營業員任職關聯",
  mandate: "已查驗本件有效委託與期限",
  signature: "已查驗本版經紀人簽章及授權期間",
  copy: "已核對文案、價格、照片順序與留存稿一致，署名獲准公開",
};
type Item = {
  version: string | null;
  fields: Record<string, string> | null;
  decision: string | null;
  reason: string | null;
  edition: boolean;
  current: boolean;
  visible: boolean;
  valid: boolean;
  editable: boolean;
  title: string;
  agentKind: string;
  company: string;
  branch: string;
  number: string;
  permit: string | null;
  baseHash: string;
  editHash: string | null;
  copy?: { title: string; price: number; description: string; photos: string[] };
};
const style = "block w-full min-h-11 min-w-0 rounded-xl border bg-background p-2 text-base";
const proof = "[A-Za-z0-9_\\-]{4,48}";
export function AdCase({ lid, founder = false }: { lid: string; founder?: boolean }) {
  const [info, show] = useState<Item>(),
    [busy, set] = useState(false),
    [msg, say] = useState(""),
    [useApproved, confirm] = useState(false),
    [action, choose] = useState("");
  async function call(op: string, data: Record<string, unknown> = {}) {
    if (busy) return;
    set(true);
    say("");
    try {
      const r = await db.rpc("av_ad_case", { _lid: lid, _op: op, _data: data });
      if (r.error || !r.data) throw Error(r.error?.message);
      if (op === "read" || op === "inspect") {
        show(r.data);
        confirm(false);
        choose("");
        return;
      }
      show(undefined);
      say(
        (
          {
            return: "已退回，房仲可檢視原因並重新送審。",
            revoke: "已停止公開與分享。",
            approve: "核准完成。私人稿仍須由房仲確認上架或套用。",
            submit: "已送交創辦人查核。核准前不會發佈本稿。",
          } as Record<string, string>
        )[op] ?? "已記錄。",
      );
    } catch (e) {
      say(
        e instanceof Error && e.message === "Stale"
          ? "申請或物件已變更，請重新讀取，再確認內容。"
          : e instanceof Error && e.message === "Limit"
            ? "送審次數已達上限，請稍後再試。"
            : "未完成。請核對資格、公司及許可字號、證別、佐證、有效期限與權限，創辦人須完成雙重驗證。",
      );
    } finally {
      set(false);
    }
  }
  const sales = founder ? info?.fields?.["role"] === "sales" : info?.agentKind.includes("營業員");
  const keys = (obj: Record<string, string>) =>
    Object.keys(obj).filter(
      (k) => sales || !["staff", "number", "staffEnd", "staffJob"].includes(k),
    );
  const pending = info?.version && !info.decision;
  return (
    <section className="min-w-0 rounded-xl bg-secondary p-3 text-sm [overflow-wrap:anywhere]">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => void call(founder ? "inspect" : "read")}
      >
        {info ? "重新讀取" : founder ? "讀取本件待審資料" : "廣告署名與送審"}
      </Button>
      {info && (
        <form
          key={info.version ?? "first"}
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget),
              get = (k: string) => String(d.get(k) ?? "").trim();
            if (founder) {
              if (
                !action ||
                !window.confirm(
                  "確認處理 " + listingRef(lid) + " ？核准原已上架物件將恢復公開，撤回則停止公開。",
                )
              )
                return;
              void call(action, {
                version: info.version,
                proof: get("proof"),
                reason: get("reason"),
                checks: Object.fromEntries(keys(checks).map((k) => [k, d.has(k)])),
              });
            } else {
              if (!validPermit(get("permit"))) {
                say(permitHelp);
                return;
              }
              const edition = get("edition") === "edit";
              void call("submit", {
                version: info.version,
                edition,
                snapshot: edition ? info.editHash : info.baseHash,
                consent: "authorized-signed-v3",
                fields: {
                  role: sales ? "sales" : "broker",
                  mode: get("mode"),
                  ...Object.fromEntries(keys(labels).map((k) => [k, get(k)])),
                },
              });
            }
          }}
        >
          <h3 className="font-semibold">
            {info.title} ·{" "}
            {info.visible ? "目前公開" : info.valid ? "署名有效，尚未公開" : "暫停公開與分享"}
          </h3>
          <p>
            {info.version
              ? (info.edition ? "修改稿" : "原稿") +
                " · " +
                (pending
                  ? "待審"
                  : info.decision === "approve"
                    ? "曾核准"
                    : info.decision === "return"
                      ? "退回補件"
                      : "已撤回")
              : "尚未送審"}
            {info.version && !info.current ? " · 版本已變更，請核對最新內容" : ""}
          </p>
          {info.reason && <p className="rounded-xl bg-background p-3">原因 · {info.reason}</p>}
          <p>
            資格登記 · {info.company}／{info.branch} · {info.agentKind} {info.number}
          </p>
          <p>
            原件由經紀業私人保管，僅填可供雙方調閱的代碼（4–48
            位英數、底線或短線）。不得填聯絡資訊、網址或契約全文。佐證代碼與期限不公開。
          </p>
          <fieldset disabled={busy} className="grid min-w-0 gap-3">
            {founder ? (
              info.fields && (
                <>
                  <p>{info.fields["mode"]}</p>
                  {keys(labels).map((k) => (
                    <p key={k}>
                      {labels[k]} · {info.fields?.[k]}
                    </p>
                  ))}
                  {info.copy && (
                    <details>
                      <summary>
                        送審快照 · {info.copy.title} · {info.copy.price} 元 ·{" "}
                        {info.copy.photos.length} 張
                      </summary>
                      <p className="whitespace-pre-wrap">{info.copy.description}</p>
                      <p>照片編號（依刊登順序）</p>
                      {info.copy.photos.map((id, i) => (
                        <p key={id}>
                          {i + 1} · {id}
                        </p>
                      ))}
                    </details>
                  )}
                  <a
                    href="https://resim.moi.gov.tw/"
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    開啟內政部不動產服務業查詢
                  </a>
                  <label>
                    逐件處置
                    <select
                      required
                      className={style}
                      value={action}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option value="">請選擇</option>
                      {pending && info.current && <option value="approve">核准本稿</option>}
                      {pending && <option value="return">退回補件</option>}
                      <option value="revoke">撤回整件公開及分享</option>
                    </select>
                  </label>
                  {action === "approve" ? (
                    <>
                      {keys(checks).map((k) => (
                        <label key={k}>
                          <input type="checkbox" name={k} required /> {checks[k]}
                        </label>
                      ))}
                      <label>
                        內部查核紀錄代碼
                        <input required name="proof" pattern={proof} className={style} />
                      </label>
                    </>
                  ) : (
                    action && (
                      <label>
                        原因（不含個資）
                        <textarea
                          className={style}
                          name="reason"
                          required
                          minLength={3}
                          maxLength={300}
                        />
                      </label>
                    )
                  )}
                  {!action && <p role="status">請先選擇審核結果，再確認處理。</p>}
                  <Button type="submit" disabled={!action}>
                    確認處置
                  </Button>
                </>
              )
            ) : (
              <>
                <label>
                  送審版本
                  <select className={style} name="edition" required>
                    <option value="">請確認稿件</option>
                    <option value="base">目前物件原稿</option>
                    {info.editable && <option value="edit">已儲存的私人修改稿</option>}
                  </select>
                </label>
                <label>
                  經營方式
                  <select required className={style} name="mode">
                    <option value="">請選擇</option>
                    <option>加盟經營</option>
                    <option>非加盟經營</option>
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={useApproved}
                    onChange={(e) => confirm(e.target.checked)}
                  />{" "}
                  我已核對並同意帶入本人核准資料（會重設對應欄位）
                </label>
                {keys(labels).map((k) => {
                  const initial: Record<string, string | undefined> = {
                    agency: info.company,
                    permit: info.permit ?? undefined,
                    branch: info.branch,
                    [sales ? "number" : "cert"]: info.number,
                  };
                  const ref = k === "mandate" || k === "signature";
                  return (
                    <label key={k + (initial[k] ? String(useApproved) : "")}>
                      {labels[k]}
                      <input
                        required
                        autoComplete="off"
                        name={k}
                        type={k.endsWith("End") ? "date" : "text"}
                        pattern={ref ? proof : undefined}
                        maxLength={k === "agency" || k === "branch" ? 60 : 48}
                        className={style}
                        defaultValue={useApproved ? initial[k] : ""}
                      />
                    </label>
                  );
                })}
                <label>
                  <input type="checkbox" required />{" "}
                  本人確為本件刊登者，已取得公開署名授權、有效委託並留存本版經紀人簽章稿，資料與所選版本一致。
                </label>
                <Button type="submit">{pending ? "重新送審並取代待審稿" : "送交逐件審核"}</Button>
              </>
            )}
          </fieldset>
        </form>
      )}
      <p role="status">{busy ? "處理中…" : msg}</p>
    </section>
  );
}
export function AdReview() {
  const [lid, set] = useState(""),
    [msg, say] = useState(""),
    [items, list] = useState<{ lid: string; title: string }[]>([]);
  return (
    <details className="my-4 rounded-2xl border p-4">
      <summary className="cursor-pointer font-semibold">廣告署名查核與補正</summary>
      <p className="my-3 text-sm">
        創辦人雙重驗證限定。逐件比對原件與官方登記，缺少佐證請退回。平台查核不代表政府認證。
      </p>
      <Button
        type="button"
        onClick={async () => {
          list([]);
          try {
            const r = await db.rpc("av_ad_inbox");
            if (r.error) throw Error();
            list(r.data);
            say("待審 " + r.data.length + " 件（最早 50 件）");
          } catch {
            say("請確認創辦人權限與雙重驗證。");
          }
        }}
      >
        查看待審廣告
      </Button>
      <p role="status">{msg}</p>
      {items.map((i) => (
        <button
          type="button"
          className="block min-h-11 break-all text-left underline"
          key={i.lid}
          onClick={() => set(i.lid)}
        >
          {listingRef(i.lid)} · {i.title}
        </button>
      ))}
      <form
        className="my-3"
        onSubmit={(e) => {
          e.preventDefault();
          const id = listingIdFromRef(String(new FormData(e.currentTarget).get("ref")));
          set(id ?? "");
          say(id ? "" : "請確認物件編號");
        }}
      >
        <label>
          物件編號 AV-…
          <input name="ref" required className={style} />
        </label>
        <Button type="submit" variant="outline">
          選取物件
        </Button>
      </form>
      {lid && (
        <>
          <p>{listingRef(lid)}</p>
          <AdCase key={lid} lid={lid} founder />
        </>
      )}
    </details>
  );
}
