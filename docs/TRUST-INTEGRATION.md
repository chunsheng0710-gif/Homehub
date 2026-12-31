# 五路整合交接與回復

基準 d6fd1f27，信任中心 bb6af394。整合提交 7025c58d 依序納入工作台 62699739、體驗 62684b45、買方 a22cffae、資料 8ab67815。各線原始交接文件只描述其獨立快照。整合版沿用主線 CI，不加入分支專用工作流程。

- 訪客可從頁尾開啟 /trust。會員以自己的登入身分提交、回覆、撤回及下載部分資料。更正、完整調閱或刪除須核身後由人工處理，案件結案不會直接刪帳。只收必要文字，不傳文件。創辦人須完成 MFA。解除限制後仍須依原流程重新上架。
- 房仲從物件管理開啟工作台。待補審房源只在授權私人管理介面處理。物件頁保留搜尋返回資訊。行情報告與動態 sitemap 只列公開入口及合格統計頁，暫不收錄個別物件。
- 保留 Google 外開備援。未完成法務與保留期限審查前不開啟新增反向需求原型或 Data5 分析，不套用其候選 SQL。既有 Match 維持原流程。

## 資料庫

先確認 P0 ad-proof 已安裝，已核對備份範圍及還原方式。以下受影響命名空間在變更前都是空的，若已有物件，停止並重新比對，勿重跑或覆寫。保留既有表、函式、檔案與資料。

```sql
select to_regnamespace('av_trust'),to_regprocedure('public.av_trust_case(uuid,text,jsonb)'),to_regprocedure('public.av_my_plans(uuid,jsonb)');
```

在同一交易依序執行 scripts/release/trust.sql、scripts/release/private-plans.sql。僅新增四張 RLS 私表與兩個身分綁定 RPC。不要執行 tests/buyer 的候選結構。確認 anon 無執行權、無直接表權限、公開數量及照片不變，再以兩個開關同時啟用買方計畫，僅在隔離環境測試寫入。不得在正式環境建立測試會員。

回復時先關閉新入口並回到已驗證版本 d6fd1f27，必要時依序執行 scripts/release/private-plans-rollback.sql、scripts/release/trust-rollback.sql 凍結兩個 RPC。新案件、稽核與私人計畫原地保留。不刪 schema，不自動解除既有管制。重新啟用前需複查權限與版本，禁止重新建立或清空資料表。
