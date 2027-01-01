import { validPermit, permitHelp } from "./agency-permit";
import { z } from "zod";
import { emailSchema } from "./auth-validation";

export const qualificationSchema = z
  .object({
    brokerage_name: z.string().trim().min(1).max(100),
    branch_name: z.string().trim().min(1).max(100),
    brokerage_license_number: z
      .string()
      .trim()
      .max(50)
      .refine((v) => !v || validPermit(v), permitHelp)
      .refine((v) => !/^\d{8}$/.test(v), "統編請填在公司統編欄"),
    company_tax_id: z
      .string()
      .trim()
      .regex(/^(?:[0-9]{8})?$/)
      .default(""),
    credential_type: z.string().trim().min(1).max(50),
    credential_number: z.string().trim().min(1).max(50),
    contact_email: emailSchema,
    contact_phone: z.string().trim().min(1).max(30),
  })
  .strict()
  .refine(
    (v) => Boolean(v.company_tax_id) !== Boolean(v.brokerage_license_number),
    "公司統編與許可字號請擇一填寫",
  );

export const reviewSchema = z
  .object({
    applicationId: z.string().uuid(),
    status: z.enum(["approved", "rejected", "needs_revision"]),
    note: z.string().trim().max(1000),
  })
  .strict()
  .refine((value) => value.status === "approved" || value.note.length > 0, {
    message: "拒絕或退回補件必須填寫原因",
    path: ["note"],
  });

export type Qualification = z.infer<typeof qualificationSchema>;

export const registryReview = z
  .object({
    applicationId: z.string().uuid(),
    version: z.string().datetime({ offset: true }),
    status: z.enum(["record", "approved", "rejected", "needs_revision"]),
    note: z.string().trim().max(1000),
    business: z.boolean(),
    permit: z.boolean(),
    credential: z.boolean(),
    employment: z.boolean(),
    license: z.string().trim().max(100),
    until: z.string().regex(/^(?:[0-9]{4}-[0-9]{2}-[0-9]{2})?$/),
    evidence: z.string().trim().max(400),
  })
  .strict()
  .refine((v) =>
    v.status === "approved"
      ? Boolean(
          v.evidence &&
          validPermit(v.license) &&
          v.until &&
          v.business &&
          v.permit &&
          v.credential &&
          v.employment,
        )
      : v.status === "record"
        ? Boolean(v.evidence)
        : Boolean(v.note),
  );
