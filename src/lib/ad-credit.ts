import { z } from "zod";
export const adSchema = z
  .object({
    branch: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[一-鿿A-Za-z0-9（）()·・ -]+$/u)
      .refine((v) => !/[0-9]{8}/.test(v)),
    agency: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[一-鿿A-Za-z0-9（）()·・ -]+$/u)
      .refine((v) => !/[0-9]{8}/.test(v)),
    broker: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .regex(/^[一-鿿A-Za-z·・ ]+$/u),
    staff: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .regex(/^[一-鿿A-Za-z·・ ]+$/u),
    kind: z.enum(["不動產經紀營業員", "不動產經紀人"]),
    permit: z
      .string()
      .trim()
      .min(4)
      .max(48)
      .regex(/^[一-鿿A-Za-z0-9（）() -]+$/u)
      .regex(/[0-9]/)
      .refine((v) => !/[0-9]{9}/.test(v)),
    cert: z
      .string()
      .trim()
      .min(4)
      .max(48)
      .regex(/^[一-鿿A-Za-z0-9（）() -]+$/u)
      .regex(/[0-9]/)
      .refine((v) => !/[0-9]{9}/.test(v)),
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
  .strict()
  .refine(
    (c) =>
      /[一-鿿A-Za-z]/u.test(c.permit) &&
      /[一-鿿A-Za-z]/u.test(c.cert) &&
      (c.kind === "不動產經紀人"
        ? c.staff === c.broker && c.number === c.cert
        : c.number !== c.cert),
  );
export function adLines(raw: unknown) {
  const result = adSchema.safeParse(raw);
  if (!result.success) return null;
  const c = result.data;
  return [
    c.agency,
    c.franchise ? "加盟經營" : "非加盟經營",
    c.branch,
    "經紀業許可字號｜" + c.permit,
    "簽章經紀人｜" + c.broker + " · 不動產經紀人證書 " + c.cert,
    ...(c.kind === "不動產經紀營業員"
      ? ["刊登營業員｜" + c.staff + " · 不動產經紀營業員證明 " + c.number]
      : []),
    "平台資料查核 · 非政府認證，無交易安全保證",
  ];
}
export function requireAd(raw: unknown) {
  const lines = adLines(raw);
  if (!lines) throw Error("待補正廣告署名");
  return lines;
}
