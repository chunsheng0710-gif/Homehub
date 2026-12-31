import { listingRef } from "@/lib/listing-reference";
const mailbox = "arelvoni.business@gmail.com";
export function RightsHelp({ listingId }: { listingId?: string }) {
  const reference = listingId ? "物件編號 " + listingId : "請提供公開物件連結或案件編號";
  return (
    <>
      {" "}
      <a
        href={listingId ? "/trust?ref=" + listingRef(listingId) + "#cases" : "/trust"}
        className="inline-flex min-h-11 items-center font-semibold underline"
      >
        {listingId ? "線上檢舉與進度查詢" : "信任中心、客服與隱私權"}
      </a>
      <details className="max-w-xl rounded-2xl border bg-background px-4 text-sm">
        <summary className="min-h-12 cursor-pointer py-4 font-semibold">
          {listingId ? "檢舉這筆物件或提出申訴" : "侵權檢舉與下架申訴"}
        </summary>
        <div className="space-y-3 pb-4 leading-relaxed">
          <p>
            若照片、文案、格局圖或位置資訊疑似遭未授權使用，請提供物件連結、爭議內容、權利關係和可供核對的證明。申訴請附案件編號與授權範圍。
          </p>
          <p className="break-words text-muted-foreground">
            請遮蔽證件號碼、私人地址及無關個資。點選後將開啟郵件草稿，請確認內容再自行寄出。若無法開啟，請寄至{" "}
            {mailbox}。
          </p>
          <div className="flex flex-wrap gap-3">
            {["侵權檢舉", "下架申訴"].map((kind) => (
              <a
                key={kind}
                className="inline-flex min-h-11 items-center rounded-xl bg-secondary px-4 font-semibold text-primary"
                href={
                  "mailto:" +
                  mailbox +
                  "?subject=" +
                  encodeURIComponent("ARELVONI " + kind + (listingId ? " " + listingId : "")) +
                  "&body=" +
                  encodeURIComponent(
                    reference + "\n爭議內容及原因：\n權利或授權依據：\n希望處理方式：\n",
                  )
                }
              >
                {kind}
              </a>
            ))}
          </div>
        </div>
      </details>
    </>
  );
}
