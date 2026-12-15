import { randomUUID } from "node:crypto";
import { subscriptionPrice } from "./billing-mock.mjs";

export const agentIds = [
  "82000000-0000-4000-8000-000000000001",
  "82000000-0000-4000-8000-000000000002",
];
const subscriptions = [];
const audit = [];
export function resetSubscriptions() {
  subscriptions.length = 0;
  audit.length = 0;
}
export function subscriptionRead(name, id, founder, req, url, send) {
  if (!["agent_subscriptions", "subscription_draft_audit"].includes(name)) return false;
  if (req.method !== "GET") {
    send(403, { message: "direct write denied" });
    return true;
  }
  if (name === "subscription_draft_audit") {
    send(200, id === founder ? [...audit].reverse() : []);
    return true;
  }
  const filter = url.searchParams.get("agent_id");
  send(
    200,
    subscriptions
      .filter((row) => id === founder || row.agent_id === id)
      .filter((row) => !filter || filter === "eq." + row.agent_id)
      .reverse(),
  );
  return true;
}
export function subscriptionRpc(name, id, founder, input, send) {
  if (name === "current_member_active") {
    send(200, true);
    return true;
  }
  if (
    ![
      "create_agent_subscription_draft",
      "cancel_agent_subscription_draft",
      "preview_agent_subscription_quota",
    ].includes(name)
  )
    return false;
  const deny = () => send(403, { message: "subscription authorization denied" });
  if (input._expected !== id) {
    deny();
    return true;
  }
  const row = subscriptions.find((r) => r.id === input._subscription);
  if (name === "preview_agent_subscription_quota") {
    if (!row || (id !== founder && row.agent_id !== id)) {
      deny();
      return true;
    }
    const price = subscriptionPrice(row.price_id);
    const used = row.agent_id === agentIds[0] ? 12 : 0;
    const actualQuota = row.agent_id === agentIds[0] ? 15 : 0;
    send(200, {
      ownerId: id,
      subscriptionId: row.id,
      status: row.status,
      priceTwd: price.price_twd,
      priceVersion: price.version,
      durationDays: price.duration_days,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      publishedCount: used,
      draftQuota: price.listing_quota,
      draftRemaining: Math.max(0, price.listing_quota - used),
      actualQuota,
      actualRemaining: Math.max(0, actualQuota - used),
      grantsEntitlement: false,
    });
    return true;
  }
  if (id !== founder) {
    deny();
    return true;
  }
  if (!input._reason?.trim() || input._reason.length > 500) {
    send(400, { message: "reason required" });
    return true;
  }
  const log = (subscriptionId, action) =>
    audit.push({
      id: randomUUID(),
      subscription_id: subscriptionId,
      actor_id: id,
      action,
      reason: input._reason.trim(),
      created_at: new Date().toISOString(),
    });
  if (name === "cancel_agent_subscription_draft") {
    if (!row || row.status !== "draft") {
      send(200, false);
      return true;
    }
    row.status = "cancelled";
    log(row.id, "cancel_draft");
    send(200, true);
    return true;
  }
  const starts = Date.parse(input._starts);
  const price = subscriptionPrice(input._price, starts);
  if (
    !agentIds.includes(input._agent) ||
    !price ||
    !(starts >= Date.now() && starts <= Date.now() + 366 * 86400000) ||
    subscriptions.some((r) => r.agent_id === input._agent && r.status === "draft")
  ) {
    send(400, { message: "invalid subscription draft" });
    return true;
  }
  const created = {
    id: randomUUID(),
    agent_id: input._agent,
    price_id: price.id,
    starts_at: new Date(starts).toISOString(),
    ends_at: new Date(starts + price.duration_days * 86400000).toISOString(),
    status: "draft",
    created_at: new Date().toISOString(),
  };
  subscriptions.push(created);
  log(created.id, "create_draft");
  send(200, created.id);
  return true;
}
