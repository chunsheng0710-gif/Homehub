export function photoTotals(
  ids: string[],
  rows: readonly { listing_id: string; ready: boolean }[] | null,
) {
  const result = new Map(ids.map((id) => [id, 0]));
  if (!rows) return null;
  for (const row of rows) {
    if (!row.ready || !result.has(row.listing_id)) continue;
    const next = result.get(row.listing_id)! + 1;
    if (next > 30) return null;
    result.set(row.listing_id, next);
  }
  return result;
}
export function publishHint(
  active: boolean,
  remaining: number,
  editing: boolean,
  photos: boolean,
  signed: boolean,
) {
  if (photos) return "請先關閉照片管理，再確認刊登授權。";
  if (editing) return "請先儲存並關閉編輯頁。";
  if (!active) return "刊登資格或優惠尚未生效或已到期，請查看刊登額度。";
  if (remaining <= 0) return "刊登額度已滿，請先下架其他物件。";
  if (!signed) return "核對物件與照片權利後，請勾選下方授權聲明。";
  return "已勾選授權。按「上架」並通過系統檢查後，物件才會公開。";
}
export function publicationError(message: string) {
  switch (message) {
    case "Ad verification required":
      return "請將物件編號交創辦人核對經紀業、加盟狀態、服務人員證照及委託期限。草稿已保留。";
    case "Stale listing":
      return "物件或照片已變更，請核對最新內容並重新勾選授權。";
    case "External source or precise coordinates":
      return "請移除公開欄位中的外部網址或精確座標，並核對來源授權。";
    case "Private address in public fields":
      return "公開欄位含私人地址，請編輯物件並移除門牌等資訊。";
    default:
      return "無法確認上架結果，請重新整理並確認刊登權限、額度及地址。";
  }
}
