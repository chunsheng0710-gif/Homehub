import { fits, type Need, type Home } from "./buyer-match";
type Request = {
  id: string;
  need: Need;
  expires: number;
  offers: Map<string, { agent: string; state: "new" | "accepted" | "dismissed" }>;
};
// Single-process, opt-in exchange. No contact details, disk writes or analytics.
export function exchange() {
  const requests = new Map<string, Request>();
  const rates = new Map<string, number[]>();
  function sweep() {
    const now = Date.now();
    for (const [k, v] of requests) if (v.expires <= now) requests.delete(k);
    for (const [k, v] of rates) if ((v.at(-1) ?? 0) <= now - 60000) rates.delete(k);
  }
  function limit(actor: string) {
    sweep();
    const recent = (rates.get(actor) ?? []).filter((t) => t > Date.now() - 60000);
    if (recent.length >= 12 || (!rates.has(actor) && rates.size >= 2000))
      throw Error("Rate limited");
    rates.set(actor, [...recent, Date.now()]);
  }
  function mine(actor: string, rid?: string) {
    sweep();
    const r = requests.get(actor);
    if (!r || r.id !== rid) throw Error("Expired request");
    return r;
  }
  function eligible(actor: string, home: Home) {
    sweep();
    return [...requests]
      .filter(
        ([buyer, r]) =>
          buyer !== actor &&
          fits(r.need, home) &&
          r.offers.size < 12 &&
          !r.offers.has(home.id) &&
          ![...r.offers.values()].some((v) => v.agent === actor),
      )
      .map(([, r]) => r);
  }
  return {
    sweep,
    open(actor: string, need: Need) {
      limit(actor);
      if (requests.size >= 500 || requests.has(actor)) throw Error("Unavailable");
      requests.set(actor, {
        id: crypto.randomUUID(),
        need,
        expires: Date.now() + 86400000,
        offers: new Map(),
      });
    },
    close(actor: string, rid: string) {
      mine(actor, rid);
      requests.delete(actor);
    },
    discover(actor: string, home: Home) {
      return eligible(actor, home)
        .slice(0, 20)
        .map(({ id, need }) => ({ id, need }));
    },
    send(actor: string, home: Home, rid: string) {
      limit(actor);
      const r = eligible(actor, home).find((v) => v.id === rid);
      if (!r) throw Error("Unavailable");
      r.offers.set(home.id, { agent: actor, state: "new" });
    },
    review(actor: string, rid: string, home: Home, accept: boolean) {
      const r = mine(actor, rid),
        o = r.offers.get(home.id);
      if (!o || o.state === "dismissed" || !fits(r.need, home)) throw Error("Unavailable");
      o.state = accept ? "accepted" : "dismissed";
    },
    snapshot(actor: string) {
      sweep();
      const r = requests.get(actor);
      if (!r) return null;
      return {
        id: r.id,
        need: r.need,
        expires: r.expires,
        ids: [...r.offers].filter(([, o]) => o.state !== "dismissed").map(([id]) => id),
      };
    },
    read(actor: string, rid: string, homes: Home[]) {
      const r = mine(actor, rid);
      return homes
        .filter(
          (h) => fits(r.need, h) && r.offers.has(h.id) && r.offers.get(h.id)?.state !== "dismissed",
        )
        .map((home) => ({ home, accepted: r.offers.get(home.id)?.state === "accepted" }));
    },
  };
}
export const board = exchange();
setInterval(board.sweep, 60000).unref?.();
