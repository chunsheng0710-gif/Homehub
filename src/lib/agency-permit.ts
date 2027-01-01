// Only brokerage permits may carry a long official reference. Never normalize or truncate.
export function validPermit(value: string) {
  return (
    /^[一-鿿A-Za-z0-9（）() -]{4,48}$/u.test(value) &&
    /[一-鿿A-Za-z]/u.test(value) &&
    /[0-9]/.test(value) &&
    (!/[0-9]{9}/.test(value) || /^[一-鿿]{2,18}字第[1-9][0-9]{8,13}號$/u.test(value))
  );
}
export const permitHelp =
  "請依官方登記填寫完整許可字號。長文號須包含機關字軌、字第、完整數字及號。不要填統編或電話。";
