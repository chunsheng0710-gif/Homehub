# ARELVONI 5.0 發布及驗收紀錄

每輪讀取 main、ci/arelvoni-4-consolidated、兩個 Actions 結果、Render live 提交與 Supabase 遷移紀錄。本文件的版本僅作歷史紀錄。不可據此直接發布。

## 2026-12-28 來源盤點

- 公開搜尋與詳情走 public_property_listings。當日正式庫查詢共 0 筆房源。禁止用示範房源或其他網站的案件補足。舊版 src/data/listings.ts 與 agents.ts 僅供隔離測試。原 p1 至 p6 照片欠授權證據，不可發布。每次正式建置後執行 python3 tests/check-release-content.py 掃描伺服器與前端輸出，仍需人工查核新增來源。
- 內政部國土測繪中心 TOWN_MOI_1140318 行政界線經 pdmaptw 轉製。更新紀錄與各檔版本見 src/data/boundary-sources.json。簡化主外環供選區使用，省略小島與內環，不能當作門牌、成交位置或測量界址。區界與歷史成交資料授權及取得途徑見 [來源與發布程序](VIEWING-RIGHTS-RELEASE.md)。目前只有西屯區單批歷史統計，絕不將開價塗成成交熱區。
- 授權收據僅證明聲明動作。若疑似侵權，先由具權限管理者停刊，核對委託範圍、作者、來源、商業重製與網路公開權限、期限及個資，再通知處理結果。申訴由人工查核，不自動復刊。檢舉或申訴按鈕只開啟郵件草稿。不得把未寄出的草稿列作已受理。保留最小必要證據，不把個資或爭議素材加入版控。參考[智慧財產局說明](https://www.tipo.gov.tw/tw/copyright/774-5053.html)。

## 上線條件

1. 候選 SQL 僅在拋棄式 PostgreSQL 驗收。需依專案管理程序取得可逆正式遷移、備份還原驗證與權限核對，禁止直接執行測試腳本。若有舊公開刊登，須先逐筆隔離及查證。照片異動後重簽，勿放寬照片雙鎖。若回退應用，保留收據及預約並停止不相容的寫入。
2. 通過完整 CI 後才能依既有授權合併。核對 main 完整測試、正式資料庫相容、Render 設定及同版本去重。網域解析、冷啟動、七條路由與 CSP 均需複測。不得自動購買網域、主機或商店資格。
3. 在確認穩定的 HTTPS 來源以 iPhone Safari 開啟，分享 → 加入主畫面 → 打開為網頁 App → 加入。從主畫面啟動，核對圖示、獨立模式、安全區、系統深淺色、減少動態、離線後重試、分享房源與登出換帳號。Android 以 Chrome 安裝後重做。記錄裝置、系統、網址與提交。瀏覽器模擬不可替代實機。不可將登入或私照放入快取。
4. 未完成項目包括受控的自願推播與退訂、降價及搜尋通知、會員偏好與追蹤、跨頁比較、可信任點位與生活機能。未核准前保持定位及外部地圖服務關閉。確認撤銷、去重與跨帳號隔離後才能發送通知。

## 原生版本準備

優先讓 PWA 通過實機驗收。後續以 [Capacitor](https://capacitorjs.com/docs) 評估共用 React 介面。TanStack 的伺服器函式與 Supabase 權限檢查繼續在 HTTPS 後端執行，先證明本機打包的前端可安全呼叫後端。不得把伺服器秘密打包。原生相簿選取、相機、HEIC 去定位資訊、行事曆、分享與深層連結、Keychain 或 Keystore 憑證隔離與登出撤銷逐項實測。推播僅在主動訂閱後使用，鎖定螢幕不顯示地址與聯絡資料。

[Apple 審查規範](https://developer.apple.com/app-store/review/guidelines/) 第 4.2 節要求足夠原生價值。準備 [App 內刪除帳號](https://developer.apple.com/support/offering-account-deletion-in-your-app/) 和 [Google Play 網頁刪除入口](https://support.google.com/googleplay/android-developer/answer/13327111?hl=zh-Hant)，先釐清法定保留資料、授權收據與刪除期限。補齊隱私標示、相機用途、真機截圖與審查測試帳號。僅評估可用 iPhone 啟動的雲端建置，簽署及付費另行授權。

商店文案草稿「寓序里讓你依縣市、行政區、價格與坪數找房，並排比較物件，分清刊登開價與歷史成交統計。」只在功能正式可用後採用。截圖限已核准可展示內容，沒有房源時展示真實空狀態。
