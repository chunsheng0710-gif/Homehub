import type { InquiryScope, inquiryResults } from "./inquiries";
import type { SendInput } from "./quick-replies";
import type { z } from "zod";
type Row = z.infer<typeof inquiryResults>["inquiries"][number];
type Entry = { scope: InquiryScope; choice: number; at: number; nonce: string };
type Room = { expires: number; log: Entry[] };
const rooms = new Map<string, Room>();
const rates = new Map<string, number[]>();
export function clearChat(id: string) {
  rooms.delete(id);
}
function sweep() {
  const now = Date.now();
  for (const [id, r] of rooms) if (now >= r.expires) rooms.delete(id);
  for (const [id, h] of rates) if (now - (h.at(-1) ?? 0) >= 60000) rates.delete(id);
}
setInterval(sweep, 60000).unref?.();
function eligible(row: Row) {
  return row.listing_visible && (row.status === "new" || row.status === "read");
}
// Called only with rows obtained from the current user's scoped RPC.
export function chatFor(row: Row) {
  const room = rooms.get(row.id);
  if (!room || !eligible(row) || Date.now() >= room.expires) return [];
  return room.log.map(({ scope, at, choice }) => ({ scope, at, choice }));
}
export function sendQuick(data: SendInput, rows: Row[]) {
  const row = rows.find((r) => r.id === data.inquiryId);
  if (!row || !eligible(row)) return false;
  const now = Date.now();
  const prior = rooms.get(row.id);
  const room = prior && prior.expires > now ? prior : null;
  if (!room && (data.scope !== "consumer" || rooms.size >= 500)) return false;
  const duplicate = room?.log.find((e) => e.nonce === data.nonce);
  if (duplicate) return duplicate.scope === data.scope && duplicate.choice === data.choice;
  const history = (rates.get(data.expectedOwner) ?? []).filter((t) => now - t < 60000);
  if (history.length >= 6 || (!rates.has(data.expectedOwner) && rates.size >= 1000)) return false;
  const active = room ?? { expires: now + 1800000, log: [] as Entry[] };
  if (active.log.length >= 30) return false;
  active.log.push({ scope: data.scope, choice: data.choice, at: now, nonce: data.nonce });
  rooms.set(row.id, active);
  rates.set(data.expectedOwner, [...history, now]);
  return true;
}
