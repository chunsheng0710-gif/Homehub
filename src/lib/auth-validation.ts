import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .min(1, "請輸入電子信箱")
  .max(255, "電子信箱不可超過 255 個字元")
  .email("請輸入有效的電子信箱");

export const passwordSchema = z
  .string()
  .min(8, "密碼至少需要 8 個字元")
  .max(72, "密碼最多 72 個字元");

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, "請輸入密碼"),
  })
  .strict();

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(1, "請輸入顯示名稱").max(50, "顯示名稱最多 50 個字元"),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .refine((value) => value.password === value.confirmPassword, {
    message: "兩次輸入的密碼不一致",
    path: ["confirmPassword"],
  });

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .refine((value) => value.password === value.confirmPassword, {
    message: "兩次輸入的密碼不一致",
    path: ["confirmPassword"],
  });

// No role or approval status is accepted from the browser.
export const agentApplicationInputSchema = z.object({}).strict();

export function firstValidationMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "請檢查輸入內容";
}

export function authErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("Invalid login credentials")) return "電子信箱或密碼錯誤";
  if (message.includes("Email not confirmed")) return "尚未完成信箱驗證，請先開啟驗證信中的連結";
  if (message.includes("over_email_send_rate_limit") || message.includes("429")) {
    return "嘗試次數過多，請稍後再試";
  }
  if (message.includes("Auth session missing")) return "登入狀態已失效，請重新登入";
  if (message.includes("Password should be")) return "密碼未符合安全要求，請至少輸入 8 個字元";
  return "操作未完成，請稍後再試";
}
