import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection } from "@/components/legal/LegalPage";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "隱私權政策及個人資料蒐集告知｜ARELVONI 寓序里" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage title="隱私權政策及個人資料蒐集告知">
      <LegalSection title="蒐集者及聯絡方式">
        <p>
          ARELVONI
          寓序里是平台品牌，不代表已登記的公司名稱。法定蒐集者名稱、權利行使及申訴聯絡方式須經營運方確認，正式上線前補齊。
        </p>
      </LegalSection>
      <LegalSection title="蒐集目的與資料類別">
        <p>
          為提供會員驗證、找房、收藏、搜尋紀錄、房仲資格審核、刊登管理、物件詢問、資訊安全及爭議處理，依所使用功能處理顯示名稱、信箱、帳號識別碼、登入及安全紀錄、收藏、搜尋與瀏覽紀錄。房仲申請另包含仲介公司及分店、許可與證照字號、聯絡信箱及電話、審核紀錄；刊登另有物件位置、內容及管理紀錄。詢問功能包含訊息、相關物件及同意紀錄。請勿填寫身分證、金融帳密等非必要資料。
        </p>
      </LegalSection>
      <LegalSection title="利用方式、對象、期間及地區">
        <p>
          以電子方式處理、儲存、查詢及傳送資料。授權管理人員依業務必要處理，使用 Supabase、Render
          等受託技術服務及驗證郵件服務；第三方字型請求可能傳送連線資訊。資料可能於台灣及受託服務所在境外地區處理，實際地區、備份及保存期間待營運方與供應商確認。原則上保存至服務目的消失或必要的法定、契約及爭議保存期限屆滿；依法刪除或停止處理利用。
        </p>
      </LegalSection>
      <LegalSection title="公開範圍及物件詢問">
        <p>
          公開刊登內容可供訪客瀏覽；完整地址與非公開審核資料應依權限限制。送出物件詢問前須另行同意提供詢問內容給該物件負責房仲，可於會員中心撤回；已被合法接收的資訊不一定能自對方系統收回。
        </p>
      </LegalSection>
      <LegalSection title="當事人權利">
        <p>
          依個人資料保護法，可請求查詢、閱覽、製給複製本、補充或更正、停止蒐集處理利用及刪除，不得預先拋棄。平台應核對身分並依法處理；查閱或複製本請求原則上十五日內准駁，其餘相關更正、停止及刪除請求原則上三十日內准駁，必要延長依法律通知。正式受理管道尚待確認。
        </p>
      </LegalSection>
      <LegalSection title="自由選擇及影響">
        <p>
          可不提供資料而瀏覽公開內容；未提供會員必要欄位則無法註冊或驗證，未提供房仲資格資料則無法審核，未同意詢問內容提供則無法送出詢問。註冊不等於同意行銷，行銷另依適用法規辦理。
        </p>
      </LegalSection>
      <LegalSection title="安全與異動">
        <p>
          採取權限控制、資料隔離與加密傳輸等保護措施，依法處理個資安全事件。政策重大變更將於正式實施前告知，依法需要另行同意時再取得同意。
        </p>
      </LegalSection>
    </LegalPage>
  );
}
