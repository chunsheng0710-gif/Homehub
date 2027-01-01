import { z } from "zod";
import { criteriaSchema } from "./search";
import { budgetSchema } from "./decision";

const id = z.string().uuid();
const note = z.string().max(2000);
const status = z.enum(["considering", "inquired", "booked", "visited", "excluded", "shortlisted"]);
export const statuses: Record<z.infer<typeof status>, string> = {
  considering: "考慮中",
  inquired: "已詢問",
  booked: "已預約",
  visited: "已看房",
  excluded: "已排除",
  shortlisted: "優先決策",
};
const entry = z
  .object({
    listingId: id,
    status,
    priority: z.number().int().min(1).max(5),
    tags: z.array(z.string().trim().min(1).max(24)).max(10),
    note,
    visitQuestions: z
      .array(z.object({ question: z.string().max(100), answer: z.string().max(300) }).strict())
      .max(12)
      .optional(),
    rating: z.number().int().min(1).max(5).nullable(),
    visitDay: z.string().date().nullable(),
    checked: z.array(z.string().max(80)).max(80),
  })
  .strict();
export type PlanEntry = z.infer<typeof entry>;
export const newEntry = (listingId: string): PlanEntry => ({
  listingId,
  status: "considering",
  priority: 3,
  tags: [],
  note: "",
  rating: null,
  visitDay: null,
  checked: [],
});
const alertTypes = ["price", "hidden", "returned", "new"] as const;
export type AlertType = (typeof alertTypes)[number];
export const alertLabels: Record<AlertType, string> = {
  price: "價格變動",
  hidden: "停止公開",
  returned: "重新可見",
  new: "新符合條件",
};
const observation = z
  .object({
    id,
    visible: z.boolean(),
    price: z.number().finite().positive().nullable(),
    updatedAt: z.string().max(40).nullable(),
  })
  .strict();
export type Observation = z.infer<typeof observation>;
const alert = z
  .object({
    key: z.string().max(200),
    type: z.enum(alertTypes),
    listingId: id,
    at: z.string().datetime(),
    before: z.number().nullable(),
    after: z.number().nullable(),
  })
  .strict();
export type BuyerAlert = z.infer<typeof alert>;
export const planSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    purpose: z.enum(["self", "family", "investment", "other"]),
    criteria: criteriaSchema,
    entries: z.array(entry).max(100),
    lists: z
      .array(
        z.object({ name: z.string().trim().min(1).max(40), ids: z.array(id).max(100) }).strict(),
      )
      .max(20),
    budgets: z
      .array(z.object({ name: z.string().trim().min(1).max(40), value: budgetSchema }).strict())
      .max(4),
    compareIds: z.array(id).max(4),
    notifications: z
      .object({
        enabled: z.boolean(),
        intervalHours: z.union([z.literal(1), z.literal(24), z.literal(168)]),
        types: z.array(z.enum(alertTypes)).max(4),
        lastCheck: z.string().datetime().nullable(),
        observations: z.array(observation).max(200),
        matchedIds: z.array(id).max(200),
        events: z.array(alert).max(100),
      })
      .strict(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (
      new Set(p.entries.map((x) => x.listingId)).size !== p.entries.length ||
      new Set(p.compareIds).size !== p.compareIds.length
    )
      ctx.addIssue({ code: "custom", message: "物件不可重複" });
  });
export type Plan = z.infer<typeof planSchema>;
export const planDocumentSchema = z
  .object({ id, version: z.number().int().min(1), payload: planSchema })
  .strict();
export type PlanDocument = z.infer<typeof planDocumentSchema>;
export function newPlan(name: string): Plan {
  return planSchema.parse({
    name,
    purpose: "self",
    criteria: [],
    entries: [],
    lists: [],
    budgets: [],
    compareIds: [],
    notifications: {
      enabled: false,
      intervalHours: 24,
      types: [...alertTypes],
      lastCheck: null,
      observations: [],
      matchedIds: [],
      events: [],
    },
  });
}
export function setEntry(plan: Plan, entry: PlanEntry) {
  const existing = plan.entries.some((e) => e.listingId === entry.listingId);
  return planSchema.parse({
    ...plan,
    entries: existing
      ? plan.entries.map((e) => (e.listingId === entry.listingId ? entry : e))
      : [...plan.entries, entry],
  });
}
export function deleteEntry(plan: Plan, listingId: string) {
  return planSchema.parse({
    ...plan,
    entries: plan.entries.filter((e) => e.listingId !== listingId),
    lists: plan.lists.map((l) => ({ ...l, ids: l.ids.filter((id) => id !== listingId) })),
    compareIds: plan.compareIds.filter((id) => id !== listingId),
  });
}
export function notificationCheck(
  plan: Plan,
  observations: Observation[],
  matchedIds: string[],
  now: string,
) {
  const n = plan.notifications;
  if (
    !n.enabled ||
    (n.lastCheck && Date.parse(now) - Date.parse(n.lastCheck) < n.intervalHours * 3600000)
  )
    return plan;
  const old = new Map(n.observations.map((x) => [x.id, x]));
  const events: BuyerAlert[] = [];
  const add = (
    type: AlertType,
    listingId: string,
    before: number | null,
    after: number | null,
    revision: string,
  ) => {
    const key =
      type + ":" + listingId + ":" + revision + ":" + String(before) + ":" + String(after);
    if (
      n.types.includes(type) &&
      !n.events.some((e) => e.key === key) &&
      !events.some((e) => e.key === key)
    )
      events.push({ key, type, listingId, at: now, before, after });
  };
  // First check establishes a baseline. Missing from a partial search does not mean hidden.
  if (n.lastCheck) {
    for (const current of observations) {
      const prior = old.get(current.id);
      if (!prior) continue;
      const rev = current.updatedAt ?? now;
      if (prior.visible && !current.visible) add("hidden", current.id, null, null, now);
      if (!prior.visible && current.visible) add("returned", current.id, null, null, now);
      if (
        prior.visible &&
        current.visible &&
        prior.price !== null &&
        current.price !== null &&
        prior.price !== current.price
      )
        add("price", current.id, prior.price, current.price, rev);
    }
    const previous = new Set(n.matchedIds);
    for (const listingId of matchedIds)
      if (!previous.has(listingId)) add("new", listingId, null, null, now);
  }
  return planSchema.parse({
    ...plan,
    notifications: {
      ...n,
      lastCheck: now,
      observations: observations.slice(0, 200),
      matchedIds: [...new Set(matchedIds)].slice(0, 200),
      events: [...events, ...n.events].slice(0, 100),
    },
  });
}
