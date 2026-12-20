import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection } from "@/components/legal/LegalPage";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [{ title: "服務條款｜ARELVONI 寓序里" }, { name: "robots", content: "noindex" }],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage title="服務條款">
      <LegalSection title="服務範圍與營運主體">
        <p>
          ARELVONI
          寓序里提供找房資訊及會員、房仲刊登與詢問功能，不以平台名義承諾仲介、代銷、代收款或保證成交。實際營運者法定名稱與客服管道待確認；本草案不構成已生效契約。
        </p>
      </LegalSection>
      <LegalSection title="會員與帳號">
        <p>
          請提供正確必要資料，保護帳號及密碼，不得冒用資格、侵害他人或干擾服務。房仲須通過資格審核才能刊登；未成年人或依法須代理人同意者應依法取得同意。
        </p>
      </LegalSection>
      <LegalSection title="Beta 及費用">
        <p>
          公開測試準備期間不開放正式收費；前30名符合資格創始房仲的免費90天、同時15件額度，以實際審核及有效優惠資料為準。將來付費、續約、退費及取消條件須另行明確揭露與確認，不因本草案自動扣款。照片上傳目前尚未開放。
        </p>
      </LegalSection>
      <LegalSection title="物件資訊與交易">
        <p>
          刊登者須取得合法授權並提供真實資訊。訪客應核對不動產權利、價格、用途及交易文件，不應僅依網站資訊付款。平台依其實際角色及法律負應有義務，不以條款排除法定責任。
        </p>
      </LegalSection>
      <LegalSection title="內容處理及申訴">
        <p>
          不得刊登不實、侵權、違法或洩漏個資內容。平台可基於具體違規、安全或法定事由依比例限制、下架或停權，並在適當情形提供理由及申訴途徑。正式檢舉與申訴管道待確認。
        </p>
      </LegalSection>
      <LegalSection title="權利與變更">
        <p>
          使用者保留其內容權利，授權平台在提供刊登、顯示及必要技術處理的範圍內利用。重大契約變更應事前揭露並依法處理，不限制消費者依法享有之審閱、解除契約、求償與其他權利。
        </p>
      </LegalSection>
      <LegalSection title="準據法與爭議">
        <p>依中華民國法律及依法適用之管轄規則處理；不排除消費者依法申訴、調解或訴訟的權利。</p>
      </LegalSection>
    </LegalPage>
  );
}
