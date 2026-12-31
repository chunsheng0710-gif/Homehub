import { z } from "zod";
export const adSchema = z
  .object({
    agency: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[一-鿿A-Za-z0-9（）()·・ -]+$/u)
      .refine((v) => !/[0-9]{8}/.test(v)),
    staff: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .regex(/^[一-鿿A-Za-z·・ ]+$/u),
    kind: z.enum(["不動產經紀營業員", "不動產經紀人"]),
    number: z
      .string()
      .trim()
      .min(4)
      .max(48)
      .regex(/^[一-鿿A-Za-z0-9（）() -]+$/u)
      .regex(/[0-9]/)
      .refine((v) => !/[0-9]{9}/.test(v)),
    franchise: z.boolean(),
  })
  .strict();
export function adLines(raw: unknown) {
  const result = adSchema.safeParse(raw);
  if (!result.success) return null;
  const c = result.data;
  return [
    c.agency,
    c.franchise ? "加盟經營" : "非加盟經營",
    "服務人員｜" + c.staff,
    c.kind + (c.kind === "不動產經紀人" ? "證書" : "證明"),
    c.number,
  ];
}
export function requireAd(raw: unknown) {
  const lines = adLines(raw);
  if (!lines) throw Error("待補正廣告署名");
  return lines;
}
