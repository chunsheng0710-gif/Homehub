import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck, FileCheck2, BookOpen, LifeBuoy } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { CaseDesk } from "@/components/trust/Cases";
export const Route = createFileRoute("/trust")({
  head: () => ({
    meta: [
      { title: "信任中心與客服｜ARELVONI 寓序里" },
      { name: "description", content: "了解刊登查核、房源資料、看房防詐、個人資料與申訴流程。" },
    ],
  }),
  component: Trust,
});
function Trust() {
  const { user, isLoading } = useAuth();
  return (
    <main className="mx-auto max-w-5xl px-4 py-7 pb-32 leading-7 md:px-8">
      <header className="rounded-3xl bg-[#0B1B32] p-6 text-white md:p-10">
        <ShieldCheck size={36} className="text-[#87CEFA]" aria-hidden />
        <h1 className="my-4 text-3xl font-semibold">寓序里信任中心</h1>
        <p className="max-w-lg text-slate-200">
          從第一眼看到房源，到實地看房之前，先分清楚哪些資料已核對、哪些還需要問。
        </p>
        <nav aria-label="信任服務" className="mt-5 flex flex-wrap gap-2">
          {[
            ["cases", "客服與檢舉"],
            ["safety", "防詐查證"],
            ["help", "操作教學"],
            ["policy", "條款與隱私"],
          ].map(([id, t]) => (
            <a key={id} className="rounded-full bg-white/10 px-4 py-3 text-sm" href={"#" + id}>
              {t}
            </a>
          ))}
        </nav>
      </header>
      <div className="my-6 grid gap-5 md:grid-cols-2">
        <section className="av-surface p-5 space-y-3">
          <FileCheck2 aria-hidden />
          <h2 className="text-xl font-semibold">資料已查核，代表什麼？</h2>
          <p>
            經紀業、人員資格與任職關聯經平台核對。每一版廣告另查委託期限、經紀人簽章稿、文案與照片。這只代表平台資料查核，不是政府認證，無法保證屋況、權利或交易安全。
          </p>
          <p>
            <b>待查證</b>{" "}
            表示證據不足或仍需確認。完整度計算揭露比例，有瑕疵且如實說明也計入。沒有紀錄不能推定安全。
          </p>
          <p>
            屋況與設備以各欄標示的來源為準。行情來自
            <a className="underline" href="https://data.gov.tw/dataset/18703">
              內政部實價登錄
            </a>
            ，請核對統計範圍、日期與樣本數。
          </p>
        </section>
        <section className="av-surface p-5 space-y-3 scroll-mt-24" id="safety">
          <ShieldCheck aria-hidden />
          <h2 className="text-xl font-semibold">付款前，先停一下</h2>
          <ol className="list-decimal pl-5 space-y-2">
            <li>價格明顯偏低、同圖不同地址或拒絕現場帶看，先比對行情與實際物件。</li>
            <li>向登記門市獨立確認身分、任職與委託，注意冒用證照。</li>
            <li>
              不要因催促就私付訂金。寓序里不代收交易款、不要求提供驗證碼。不要點陌生付款連結或安裝來路不明的
              App。
            </li>
          </ol>
          <a className="block py-2 underline" href="https://resim.moi.gov.tw/">
            內政部不動產服務業查詢
          </a>
          <a className="block py-2 underline" href="https://165.npa.gov.tw/">
            165 全民防騙網
          </a>
          疑似遭詐請立即聯絡銀行及警方，保留對話與款項紀錄。
        </section>
      </div>
      <section className="av-surface scroll-mt-24 p-5 md:p-8" id="cases">
        <LifeBuoy aria-hidden />
        <h2 className="my-3 text-2xl font-semibold">客服、檢舉與申訴</h2>
        {isLoading ? (
          <p>確認登入狀態…</p>
        ) : user ? (
          <CaseDesk key={user.id} owner={user.id} />
        ) : (
          <p>
            <a href="/login" className="underline">
              登入後送件與查詢紀錄
            </a>
            。未登入或無法使用帳號時，可透過下方客服信箱聯絡。
          </p>
        )}
        <p className="mt-4 break-all">
          客服信箱{" "}
          <a className="underline" href="mailto:arelvoni.business@gmail.com">
            arelvoni.business@gmail.com
          </a>
          。請勿寄送證件或未遮蔽文件。
        </p>
      </section>
      <section id="help" className="my-6 scroll-mt-24">
        <BookOpen aria-hidden />
        <h2 className="my-3 text-xl font-semibold">常見問題與教學</h2>
        {[
          [
            "買方如何安排看房？",
            "在物件頁檢視待確認清單，登入後提出詢問、預約，在會員中心確認對方回覆。請經紀業說明並提供不動產說明書，再核對現況、權利及費用。",
            "/account#account-inquiries",
          ],
          [
            "房仲如何申請、補正與上架？",
            "註冊並完成信箱驗證，在會員中心申請房仲資格。核准後建立私人草稿、上傳授權照片，再從廣告署名與送審提交本稿。退回時依原因補件，核准後再確認上架。資格與廣告須分別補正。",
            "/account#account-qualification",
          ],
          [
            "如何撤回找房需求？",
            "在找房中心開啟 Match，選擇「結束並刪除需求」。已送出的物件詢問可在詢問紀錄另行撤回。",
            "/account#account-search",
          ],
          [
            "為什麼看不到物件？",
            "未補審、過期或已下架的物件會停止公開。房仲可在管理頁查署名進度，受封鎖時可用原物件編號申訴。解除封鎖不會自動上架。",
            "/agent",
          ],
        ].map(([q, a, url]) => (
          <details key={q} className="border-b py-2">
            <summary className="cursor-pointer py-3 font-semibold">{q}</summary>
            <p>{a}</p>
            <a href={url} className="inline-block py-3 underline">
              前往操作
            </a>
          </details>
        ))}
      </section>
      <section id="policy" className="av-surface scroll-mt-24 space-y-3 p-5">
        <h2 className="font-semibold text-xl">條款、隱私與刊登規範</h2>
        <p>
          2026 年 12 月 31 日核對 ·
          以下為平台規則摘要。完整條款、資料保存期間、跨境處理與著作權通知及回復程序待法律審閱。
        </p>
        <p>
          <b>使用條款</b>
          平台提供房產資訊與聯絡工具。請勿冒用身分、濫發訊息、提出虛假檢舉或擅自轉用資料。
        </p>
        <p>
          <b>刊登責任</b>
          經紀業須取得有效委託，廣告應符合事實並標示經紀業名稱，廣告稿須由指派的經紀人簽章。刊登者須保存授權、更新狀態並為所提供的資訊負責。
        </p>
        <p>
          <b>隱私權</b>
          帳號與使用紀錄用來提供會員、聯絡與查核服務。送件資料限案件處理及稽核使用。可申請查閱、副本、更正、停止處理利用或刪除，需核對身分及必要留存義務。請在共用裝置登出並移除下載檔。
        </p>
        <p>
          <b>著作權與爭議</b>
          只使用自有或獲授權的圖文。請附爭議位置、權利關係及合法佐證說明。平台人工查核，必要時要求補件或限制公開。正式著作權通知或回復通知請先聯絡客服確認安全遞交方式。站內檢舉不等同法定通知。
        </p>
        <div className="flex flex-wrap gap-4 underline text-sm">
          {[
            ["D0060066", "不動產經紀業管理條例"],
            ["J0170001", "消費者保護法"],
            ["I0050021", "個人資料保護法"],
            ["J0070017", "著作權法"],
          ].map(([code, label]) => (
            <a key={code} href={"https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=" + code}>
              {label}
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}
