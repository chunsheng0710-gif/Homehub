import { z } from "zod";

export const crmStages = ["new", "contacted", "viewing", "negotiating", "closed"] as const;
export const crmStageLabels: Record<(typeof crmStages)[number], string> = {
  new: "新客戶",
  contacted: "已聯繫",
  viewing: "帶看中",
  negotiating: "洽談中",
  closed: "已結案",
};
export const ownerInput = z.object({ expectedOwner: z.string().uuid() }).strict();
export const workspaceInput = ownerInput.extend({ page: z.number().int().min(0).max(10000) });
export const cardFields = z
  .object({
    public_name: z.string().trim().min(1).max(50),
    bio: z.string().trim().max(500),
    opted_in: z.boolean(),
    show_listings: z.boolean(),
  })
  .strict();
export const cardInput = ownerInput.extend({ fields: cardFields });
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  });
export const clientFields = z
  .object({
    client_label: z.string().trim().min(1).max(80),
    needs: z.string().trim().max(2000),
    stage: z.enum(crmStages),
    follow_up_on: calendarDate.nullable(),
    notes: z.string().trim().max(2000),
  })
  .strict();
export const clientAction = z.discriminatedUnion("action", [
  ownerInput.extend({
    action: z.literal("create"),
    fields: clientFields,
    consent: z.literal(true),
  }),
  ownerInput.extend({
    action: z.literal("update"),
    id: z.string().uuid(),
    fields: clientFields,
  }),
  ownerInput.extend({ action: z.literal("delete"), id: z.string().uuid() }),
]);
export const publicCard = z
  .object({
    cardId: z.string().uuid(),
    publicName: z.string().min(1).max(50),
    bio: z.string().max(500),
    brokerageName: z.string().min(1),
    listings: z.array(z.object({ id: z.string().uuid(), title: z.string() }).strict()).max(50),
  })
  .strict();

export type PublicAgentCard = z.infer<typeof publicCard>;
export type ClientFields = z.infer<typeof clientFields>;
export type CardFields = z.infer<typeof cardFields>;

export function agentCardUrl(id: string) {
  return "https://arelvoni.onrender.com/agent?card=" + z.string().uuid().parse(id);
}

export function taipeiToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return [get("year"), get("month"), get("day")].join("-");
}
