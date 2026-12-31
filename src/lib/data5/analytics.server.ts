import { createHmac } from "node:crypto";
import { anonymousEvent, taipeiDay } from "./analytics";

const MAX_BYTES = 1024;
const MAX_PER_MINUTE = 120;
let bucket = { minute: -1, count: 0 };
function takeSlot() {
  const minute = Math.floor(Date.now() / 60000);
  if (bucket.minute !== minute) bucket = { minute, count: 0 };
  return ++bucket.count <= MAX_PER_MINUTE;
}
export function analyticsEnabled(secret: string | undefined, flag: string | undefined) {
  return flag === "1" && typeof secret === "string" && secret.length >= 32;
}
export function isEligibleAnalyticsRequest(request: Request) {
  const url = new URL(request.url);
  const agent = request.headers.get("user-agent") ?? "";
  return (
    request.method === "POST" &&
    request.headers.get("origin") === url.origin &&
    request.headers.get("content-type")?.split(";")[0] === "application/json" &&
    !request.headers.has("x-arelvoni-monitor") &&
    !request.headers.has("x-arelvoni-test") &&
    request.headers.get("dnt") !== "1" &&
    request.headers.get("sec-gpc") !== "1" &&
    agent.length > 0 &&
    !/bot|crawler|spider|headless|playwright|monitor|curl|wget|uptime|synthetic/i.test(agent)
  );
}
async function limitedJson(request: Request) {
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_BYTES)) throw Error("size");
  const reader = request.body?.getReader();
  if (!reader) throw Error("body");
  let size = 0,
    text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const timer = setTimeout(() => void reader.cancel().catch(() => {}), 2000);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        void reader.cancel().catch(() => {});
        throw Error("size");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export function makeDailyVisitor(secret: string, visitor: string, day: string) {
  return createHmac("sha256", secret)
    .update(day + ":" + visitor)
    .digest("hex");
}
export type Ingest = (data: {
  day: string;
  hash: string;
  id: string;
  event: string;
  city: string | null;
  source: string;
}) => Promise<boolean>;

export async function receiveAnalytics(
  request: Request,
  secret: string | undefined,
  enabled: boolean,
  ingest: Ingest,
) {
  const status = (code: number) =>
    new Response(null, {
      status: code,
      headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  if (!enabled || !secret) return status(503);
  if (!isEligibleAnalyticsRequest(request)) return status(403);
  if (!takeSlot()) return status(429);
  let raw: unknown;
  try {
    raw = await limitedJson(request);
  } catch {
    return status(400);
  }
  const parsed = anonymousEvent.safeParse(raw);
  if (!parsed.success) return status(400);
  const day = taipeiDay();
  const p = parsed.data;
  try {
    const accepted = await ingest({
      day,
      hash: makeDailyVisitor(secret, p.visitor, day),
      id: p.id,
      event: p.event,
      city: p.city,
      source: p.source,
    });
    return status(accepted ? 204 : 429);
  } catch {
    return status(503);
  }
}

// Disabled by default. No local filesystem fallback (Render storage is ephemeral).
export async function handleAnalytics(request: Request) {
  const secret = process.env["ARELVONI_DATA5_ANALYTICS_SECRET"];
  return receiveAnalytics(
    request,
    secret,
    analyticsEnabled(secret, process.env["ARELVONI_DATA5_ANALYTICS"]),
    async (p) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as unknown as {
        rpc(
          name: string,
          args: Record<string, unknown>,
        ): Promise<{ data: unknown; error: unknown }>;
      };
      const r = await db.rpc("av_data5_ingest", {
        _day: p.day,
        _hash: p.hash,
        _id: p.id,
        _event: p.event,
        _city: p.city,
        _source: p.source,
      });
      if (r.error || typeof r.data !== "boolean") throw Error("analytics unavailable");
      return r.data;
    },
  );
}
