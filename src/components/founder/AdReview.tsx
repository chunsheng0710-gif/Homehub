import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { listingIdFromRef } from "@/lib/listing-reference";
import { adSchema } from "@/lib/ad-credit";
import { Button } from "@/components/ui/button";
export function AdReview() {
  const [busy, set] = useState(false),
    [msg, say] = useState("");
  return (
    <details className="my-4 rounded-2xl border p-4">
      <summary className="cursor-pointer font-semibold">廣告署名查核與補正</summary>
      <p className="my-3 text-sm">
        僅創辦人完成雙重驗證後可送出。請逐件核對官方經紀業及人員登記、任職、證照效期、加盟關係、公開授權及委託期限。不得輸入私人聯絡方式或契約全文。填入的業者、人員、證別、字號及加盟狀態將顯示在公開廣告。
      </p>
      <form
        className="grid gap-3 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const form = e.currentTarget,
            data = new FormData(form),
            val = (n: string) => String(data.get(n) ?? "").trim();
          const lid = listingIdFromRef(val("ref")),
            revoke = val("action") === "revoke";
          const result = adSchema.safeParse({
            agency: val("agency"),
            staff: val("staff"),
            kind: val("kind"),
            number: val("number"),
            franchise: val("mode") ? val("mode") === "加盟經營" : undefined,
          });
          if (!lid || (!revoke && (!result.success || !val("expires") || !val("end")))) {
            say("請確認物件編號、署名、加盟狀態與期限。");
            return;
          }
          if (
            !window.confirm(
              (revoke
                ? "撤回此物件的公開署名並停用廣告分享"
                : "確認已查核並授權本物件使用上述署名") +
                "？\n" +
                val("ref"),
            )
          )
            return;
          set(true);
          say("");
          try {
            const db: SupabaseClient = supabase;
            const r = await db.rpc("av_check_ad", {
              _lid: lid,
              _agency: val("agency"),
              _staff: val("staff"),
              _kind: val("kind"),
              _number: val("number"),
              _franchise: val("mode") === "加盟經營",
              _expires: val("expires") || null,
              _end: val("end") || null,
              _ref: val("proof"),
              _decision: revoke ? "revoke" : "verified-public-v1",
            });
            if (r.error || r.data !== true) throw Error();
            form.reset();
            say(revoke ? "已撤回署名，未下架物件。" : "查核已記錄，未變更物件上架狀態。");
          } catch {
            say("查核未完成。請核對雙重驗證、申請資料、物件編號、字號與證照及委託期限。");
          } finally {
            set(false);
          }
        }}
      >
        <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
          {Object.entries({
            ref: "物件編號 AV-…",
            agency: "經紀業登記全名",
            staff: "服務人員姓名",
            number: "證照完整字號",
            expires: "證照有效期限",
            end: "委託截止日",
            proof: "內部查核索引（4–48 位英數、底線或短線）",
          }).map(([name, label]) => (
            <label key={name}>
              {label}
              <input
                className="block min-h-11 w-full min-w-0 rounded-lg border bg-background p-2"
                name={name}
                required={["ref", "proof"].includes(name)}
                pattern={name === "proof" ? "[A-Za-z0-9_\\-]{4,48}" : undefined}
                type={["expires", "end"].includes(name) ? "date" : "text"}
                autoComplete="off"
              />
            </label>
          ))}
          {Object.entries({
            kind: ["證照類別", "不動產經紀人", "不動產經紀營業員"],
            mode: ["經營方式", "加盟經營", "非加盟經營"],
            action: ["查核處置", "確認已完成查核及同意公開", "撤回公開署名"],
          }).map(([name, [label, ...options]]) => (
            <label key={name}>
              {label}
              <select
                className="block min-h-11 w-full rounded-lg border bg-background"
                name={name}
                required={name === "action"}
              >
                <option value="">請選擇</option>
                {options.map((v, i) => (
                  <option key={v} value={name === "action" && i === 1 ? "revoke" : v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <Button type="submit">送出查核紀錄</Button>
        </fieldset>
        <p role="status">{msg}</p>
      </form>
    </details>
  );
}
