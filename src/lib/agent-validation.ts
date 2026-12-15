import { z } from "zod";
import { emailSchema } from "./auth-validation";

export const qualificationSchema = z
  .object({
    brokerage_name: z.string().trim().min(1).max(100),
    branch_name: z.string().trim().min(1).max(100),
    brokerage_license_number: z.string().trim().min(1).max(50),
    credential_type: z.string().trim().min(1).max(50),
    credential_number: z.string().trim().min(1).max(50),
    contact_email: emailSchema,
    contact_phone: z.string().trim().min(1).max(30),
  })
  .strict();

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
