import { randomUUID } from "node:crypto";

const plans = [];
const prices = [];
const audit = [];
export function resetBilling() {
  plans.length = 0;
  prices.length = 0;
  audit.length = 0;
}
const tables = { listing_plans: plans, listing_plan_prices: prices, billing_audit_logs: audit };
const actions = ["create_listing_plan", "append_listing_plan_price", "archive_listing_plan"];
export function billingRead(name, id, founder, send) {
  if (!Object.hasOwn(tables, name)) return false;
  send(200, id === founder ? [...tables[name]].reverse() : []);
  return true;
}
export function billingWrite(name, id, founder, input, send) {
  if (!actions.includes(name)) return false;
  if (id !== founder || input._expected !== id) {
    send(403, { message: "founder required" });
    return true;
  }
  if (!input._reason?.trim() || input._reason.length > 500) {
    send(400, { message: "reason required" });
    return true;
  }
  let plan = plans.find((p) => p.id === input._plan && p.status === "draft");
  const now = new Date().toISOString();
  const log = (action, priceId = null) => {
    audit.push({
      id: randomUUID(),
      actor_id: id,
      plan_id: plan.id,
      price_id: priceId,
      action,
      reason: input._reason.trim(),
      created_at: now,
    });
  };
  if (name === "create_listing_plan") {
    if (
      !/^[a-z][a-z0-9_-]{1,39}$/.test(input._code) ||
      !input._name?.trim() ||
      plans.some((p) => p.code === input._code)
    ) {
      send(400, { message: "invalid plan" });
      return true;
    }
    plan = {
      id: randomUUID(),
      code: input._code,
      name: input._name.trim(),
      status: "draft",
      created_at: now,
    };
    plans.push(plan);
    log("create_plan");
    send(200, plan.id);
    return true;
  }
  if (!plan) {
    send(400, { message: "draft required" });
    return true;
  }
  if (name === "archive_listing_plan") {
    plan.status = "archived";
    log("archive_plan");
    send(200, true);
    return true;
  }
  const versions = prices.filter((p) => p.plan_id === plan.id);
  const valid = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  if (
    !valid(input._price, 0, 1000000) ||
    !valid(input._quota, 1, 10000) ||
    !valid(input._days, 1, 366) ||
    !(Date.parse(input._effective) > Date.now()) ||
    versions.some((p) => Date.parse(p.effective_at) >= Date.parse(input._effective))
  ) {
    send(400, { message: "invalid price version" });
    return true;
  }
  const row = {
    id: randomUUID(),
    plan_id: plan.id,
    version: versions.length + 1,
    price_twd: input._price,
    listing_quota: input._quota,
    duration_days: input._days,
    effective_at: input._effective,
    created_at: now,
  };
  prices.push(row);
  log("append_price", row.id);
  send(200, row.id);
  return true;
}

export function subscriptionPrice(id, starts) {
  const price = prices.find((p) => p.id === id);
  if (!price || starts === undefined) return price;
  if (!plans.some((p) => p.id === price.plan_id && p.status === "draft")) return undefined;
  if (
    Date.parse(price.effective_at) > starts ||
    prices.some(
      (p) =>
        p.plan_id === price.plan_id &&
        Date.parse(p.effective_at) <= starts &&
        Date.parse(p.effective_at) > Date.parse(price.effective_at),
    )
  )
    return undefined;
  return price;
}
