import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection } from "@/components/legal/LegalPage";

export const Route = createFileRoute("/listing-rules")({
  head: () => ({
    meta: [{ title: "房仲刊登規範｜ARELVONI 寓序里" }, { name: "robots", content: "noindex" }],
  }),
  component: ListingRulesPage,
});

function ListingRulesPage() {
  return (
    <LegalPage title="房仲刊登規範">
      <LegalSection title="合法資格及委託">
        <p>
          僅核准的房仲帳號得依平台權限刊登。經紀業應依法取得委託契約及必要同意後才刊登，廣告應標示實際經紀業名稱，不得以個人暱稱代替法定應揭露資訊。平台審核不代替主管機關許可。
        </p>
      </LegalSection>
      <LegalSection title="真實且完整的物件資訊">
        <p>
          價格、用途、面積及其計算方式、格局、屋齡、樓層、車位、管理費、位置、權利及限制等須依可查證事實填寫，不得以低價誘導、假物件或不實成交資訊招攬。已成交、出租、撤回委託或失效物件應立即更新或下架。
        </p>
      </LegalSection>
      <LegalSection title="廣告與照片">
        <p>
          不得誤導對法定用途、權利範圍、交通、公共設施或實際狀況的判斷。示意圖須明示，照片須具合法使用權且避免揭露住戶、車牌、證件及非必要精確位置；目前照片上傳尚未開放。
        </p>
      </LegalSection>
      <LegalSection title="個資與聯繫">
        <p>
          不得在公開欄位填寫第三人個資、完整門牌或敏感資訊；依法必須揭露之經紀業資訊應確實標示。取得詢問內容後僅於該詢問與合法交易服務必要範圍使用，不得轉售、濫發或移作其他目的。
        </p>
      </LegalSection>
      <LegalSection title="額度與處理">
        <p>
          創始房仲優惠以審核及實際資料庫額度判定，禁止借用帳號、重複刊登、規避額度。違規資訊可依法處理或下架，涉及權利爭議應保留必要證明；申訴聯絡方式待確認。
        </p>
      </LegalSection>
      <LegalSection title="法規依據">
        <p>
          不動產經紀業管理條例第21條、公平交易法第21條及公平交易委員會不動產廣告案件處理原則，並依個資與其他適用法規辦理。
        </p>
      </LegalSection>
    </LegalPage>
  );
}
