import { z } from "zod";
import { inquiryRead } from "./inquiries";
export const phrases = {
  consumer: ["請問物件還在嗎？", "想了解看房時段", "希望進一步了解物件", "謝謝，暫時不用了"],
  agent: ["收到，我會確認物件現況", "歡迎從物件頁預約看房", "我正在確認可看房時段", "謝謝您的詢問"],
} as const;
export const sendInput = inquiryRead
  .extend({
    inquiryId: z.string().uuid(),
    choice: z.number().int().min(0).max(3),
    nonce: z.string().uuid(),
  })
  .strict();
export type SendInput = z.infer<typeof sendInput>;
export function followWindow(on: string | null, stage: string, today: string) {
  if (!on || stage === "closed") return null;
  const days = (Date.parse(on) - Date.parse(today)) / 86400000;
  return days < 0 ? "逾期" : days === 0 ? "今天" : days <= 7 ? "未來七天" : null;
}
