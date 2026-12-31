import { z } from "zod";
import { isRegisteredArea } from "@/data/administrative-areas";

export const anonymousNeed = z
  .object({
    city: z.string().max(10),
    district: z.string().max(10),
    mode: z.enum(["sale", "rent"]),
    minPrice: z.number().int().nonnegative().max(1e11),
    maxPrice: z.number().int().positive().max(1e11),
    beds: z.number().int().min(0).max(20),
    parking: z.boolean(),
    days: z.number().int().min(1).max(30),
  })
  .strict()
  .refine((v) => isRegisteredArea(v.city, v.district) && v.minPrice <= v.maxPrice);
export type AnonymousNeed = z.infer<typeof anonymousNeed>;
type PrivateRequest = {
  ownerId: string;
  id: string;
  need: AnonymousNeed;
  expiresAt: number;
  published: boolean;
};
// Isolated in-memory prototype only. No server function, route, network action or contact exchange.
// Production stays disabled even when a user tries to set a client flag.
export function reversePreview(enabled = false) {
  const requests = new Map<string, PrivateRequest>();
  return {
    save(ownerId: string, raw: unknown, now: number) {
      const need = anonymousNeed.parse(raw);
      const draft = {
        ownerId,
        id: requests.get(ownerId)?.id ?? crypto.randomUUID(),
        need,
        expiresAt: now + need.days * 86400000,
        published: false,
      };
      requests.set(ownerId, draft);
      return { ...draft };
    },
    publish(ownerId: string, consent: boolean, now: number) {
      const draft = requests.get(ownerId);
      if (!enabled || !consent || !draft || draft.expiresAt <= now)
        throw new Error("需求發布尚未開放");
      draft.published = true;
    },
    withdraw(ownerId: string) {
      return requests.delete(ownerId);
    },
    search(
      actor: { id: string; approved: boolean; active: boolean },
      filter: Partial<Pick<AnonymousNeed, "city" | "district" | "mode">>,
      now: number,
    ) {
      if (!enabled || !actor.approved || !actor.active) throw new Error("無權限");
      return [...requests.values()]
        .filter(
          (r) =>
            r.ownerId !== actor.id &&
            r.published &&
            r.expiresAt > now &&
            (!filter.city || r.need.city === filter.city) &&
            (!filter.district || r.need.district === filter.district) &&
            (!filter.mode || r.need.mode === filter.mode),
        )
        .slice(0, 50)
        .map((r) => ({ id: r.id, ...r.need, expiresAt: r.expiresAt }));
    },
  };
}
