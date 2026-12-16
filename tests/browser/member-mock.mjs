import { createHmac } from "node:crypto";
import { billingRead, billingWrite, resetBilling } from "./billing-mock.mjs";

import {
  agentIds,
  resetSubscriptions,
  subscriptionRead,
  subscriptionRpc,
} from "./subscription-mock.mjs";

const ids = ["70000000-0000-4000-8000-000000000001", "70000000-0000-4000-8000-000000000002"];
const founder = "80000000-0000-4000-8000-000000000001";
const ordinaryAdmin = "80000000-0000-4000-8000-000000000002";
const target = "80000000-0000-4000-8000-000000000003";
ids.push(founder, ordinaryAdmin, target, ...agentIds);
const admins = new Set([ordinaryAdmin]);
const audit = [];
const suspended = new Set();
const moderationBlocked = new Set();
const moderationUnlisted = new Set();
const moderationAudit = [];
const inquiries = [];
const reports = [];
const state = new Map();
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
function token(id, aal = id === founder ? "aal2" : "aal1") {
  const body =
    b64({ alg: "HS256", typ: "JWT" }) +
    "." +
    b64({
      sub: id,
      aud: "authenticated",
      role: "authenticated",
      aal,
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    });
  return body + "." + createHmac("sha256", "local-ci-only").update(body).digest("base64url");
}
function user(id) {
  return {
    id,
    aud: "authenticated",
    role: "authenticated",
    email: id + "@example.test",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
}
function session(id, aal) {
  return {
    access_token: token(id, aal),
    refresh_token: "local-ci-" + id,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: user(id),
  };
}
function owner(req) {
  const value = req.headers.authorization?.slice(7);
  if (!value) return null;
  try {
    const id = JSON.parse(Buffer.from(value.split(".")[1], "base64url")).sub;
    const body = value.split(".").slice(0, 2).join(".");
    const sig = createHmac("sha256", "local-ci-only").update(body).digest("base64url");
    return ids.includes(id) && value.split(".")[2] === sig ? id : null;
  } catch {
    return null;
  }
}
export async function memberMock(req, url, send, rows, hidden) {
  const path = url.pathname;
  if (path === "/__test/member-reset" && req.method === "POST") {
    state.clear();
    resetBilling();
    resetSubscriptions();
    admins.clear();
    admins.add(ordinaryAdmin);
    audit.length = 0;
    suspended.clear();
    moderationBlocked.clear();
    moderationUnlisted.clear();
    moderationAudit.length = 0;
    inquiries.length = 0;
    reports.length = 0;
    send(200, {});
    return true;
  }
  if (path === "/__test/session" && req.method === "GET") {
    const member = url.searchParams.get("member");
    const selected = {
      a: ids[0],
      b: ids[1],
      founder,
      founderAal1: founder,
      admin: ordinaryAdmin,
      target,
      agent: agentIds[0],
      otherAgent: agentIds[1],
    }[member];
    send(200, session(selected ?? ids[0], member === "founderAal1" ? "aal1" : undefined));
    return true;
  }
  if (path === "/auth/v1/.well-known/jwks.json") {
    send(200, { keys: [] });
    return true;
  }
  const id = owner(req);
  const aal = id
    ? JSON.parse(Buffer.from(req.headers.authorization.slice(7).split(".")[1], "base64url")).aal
    : null;
  const privilegedFounder = aal === "aal2" ? founder : null;
  const factor = {
    id: "86000000-0000-4000-8000-000000000001",
    friendly_name: "CI authenticator",
    factor_type: "totp",
    status: "verified",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
  if (path === "/auth/v1/factors/" + factor.id + "/challenge" && req.method === "POST") {
    send(id === founder ? 200 : 403, {
      id: "86000000-0000-4000-8000-000000000002",
      type: "totp",
      expires_at: Math.floor(Date.now() / 1000) + 60,
    });
    return true;
  }
  if (path === "/auth/v1/factors/" + factor.id + "/verify" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const input = JSON.parse(raw || "{}");
    if (
      id !== founder ||
      input.challenge_id !== "86000000-0000-4000-8000-000000000002" ||
      input.code !== "123456"
    ) {
      send(400, { message: "invalid verification", code: "mfa_verification_failed" });
    } else {
      send(200, {
        ...session(id, "aal2"),
        user: { ...user(id), factors: [factor] },
      });
    }
    return true;
  }
  if (path === "/auth/v1/user") {
    send(
      id ? 200 : 401,
      id ? { ...user(id), factors: id === founder ? [factor] : [] } : { message: "unauthorized" },
    );
    return true;
  }
  if (path === "/auth/v1/logout") {
    send(200, {});
    return true;
  }
  const tables = [
    "agent_subscriptions",
    "subscription_draft_audit",
    "listing_plans",
    "listing_plan_prices",
    "billing_audit_logs",
    "profiles",
    "user_roles",
    "agent_applications",
    "agent_application_reviews",
    "founding_agent_benefits",
    "member_favorites",
    "member_saved_searches",
    "member_recent_views",
  ];
  const name = path.split("/").at(-1);
  if (!tables.includes(name) && !path.startsWith("/rest/v1/rpc/")) return false;
  if (!id) {
    send(401, { message: "unauthorized" });
    return true;
  }
  if (subscriptionRead(name, id, privilegedFounder, req, url, send)) return true;
  if (billingRead(name, id, privilegedFounder, send)) return true;
  if (!state.has(id))
    state.set(id, { member_favorites: [], member_saved_searches: [], member_recent_views: [] });
  const data = state.get(id);
  const result = (list) => {
    if ((req.headers.accept || "").includes("vnd.pgrst.object")) {
      send(
        list.length === 1 ? 200 : 406,
        list.length === 1 ? list[0] : { code: "PGRST116", details: "The result contains 0 rows" },
      );
    } else send(200, list);
  };
  if (name === "profiles") {
    const status = suspended.has(id) ? "suspended" : "active";
    result([{ ...user(id), display_name: "CI member", status }]);
    return true;
  }
  if (name === "user_roles") {
    result([
      { role: "consumer" },
      ...(admins.has(id) ? [{ role: "admin" }] : []),
      ...(agentIds.includes(id) ? [{ role: "agent" }] : []),
    ]);
    return true;
  }
  if (
    ["agent_applications", "agent_application_reviews", "founding_agent_benefits"].includes(name)
  ) {
    result([]);
    return true;
  }
  if (path.startsWith("/rest/v1/rpc/")) {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const input = JSON.parse(raw || "{}");
    if (subscriptionRpc(name, id, privilegedFounder, input, send)) return true;
    if (billingWrite(name, id, privilegedFounder, input, send)) return true;
    if (name === "current_platform_founder") {
      send(200, id === privilegedFounder && !suspended.has(id));
      return true;
    }
    if (name === "founder_requires_mfa") {
      send(200, id === founder && aal !== "aal2" && !suspended.has(id));
      return true;
    }
    if (name === "has_role") {
      send(200, input._user_id === id && input._role === "admin" && admins.has(id));
      return true;
    }
    if (input._expected !== id) {
      send(403, { message: "owner mismatch" });
      return true;
    }
    if (name === "create_listing_report") {
      const detail = typeof input._detail === "string" ? input._detail.trim() : "";
      const listing = input._listing;
      const eligible = rows.some((row) => row.id === listing && !hidden.has(row.id));
      const prior = inquiries.some(
        (item) => item.listing_id === listing && item.consumer_id === id,
      );
      if (suspended.has(id) || id === agentIds[0] || (!eligible && !prior)) {
        send(403, { message: "report unavailable" });
        return true;
      }
      const categories = ["misleading", "scam", "harassment", "privacy", "other"];
      const own = reports.filter((report) => report.reporter_id === id);
      const duplicate = own.some(
        (report) =>
          report.listing_id === listing &&
          report.subject === input._subject &&
          ["open", "reviewing"].includes(report.status),
      );
      if (
        !["listing", "agent"].includes(input._subject) ||
        !categories.includes(input._category) ||
        detail.length < 10 ||
        detail.length > 1000 ||
        own.length >= 10 ||
        duplicate
      ) {
        send(400, { message: "invalid report" });
        return true;
      }
      const reportId = "84000000-0000-4000-8000-" + String(reports.length + 1).padStart(12, "0");
      const now = new Date().toISOString();
      reports.push({
        id: reportId,
        reporter_id: id,
        listing_id: listing,
        subject: input._subject,
        category: input._category,
        detail,
        status: "open",
        created_at: now,
        updated_at: now,
        audit: [],
      });
      send(200, reportId);
      return true;
    }
    if (name === "my_listing_reports" || name === "founder_listing_reports") {
      const queue = name === "founder_listing_reports";
      if (suspended.has(id) || (queue && id !== privilegedFounder)) {
        send(403, { message: "report authorization required" });
        return true;
      }
      const result = reports
        .filter((report) => (queue ? report.status === input._status : report.reporter_id === id))
        .slice(-50)
        .reverse()
        .map((report) => {
          const value = {
            id: report.id,
            listing_id: report.listing_id,
            subject: report.subject,
            category: report.category,
            detail: report.detail,
            status: report.status,
            created_at: report.created_at,
            updated_at: report.updated_at,
          };
          return queue ? { ...value, audit: report.audit.slice(-5).reverse() } : value;
        });
      send(200, { ownerId: id, reports: result });
      return true;
    }
    if (name === "review_listing_report") {
      if (id !== privilegedFounder || suspended.has(id)) {
        send(403, { message: "founder required" });
        return true;
      }
      const report = reports.find((entry) => entry.id === input._report);
      const reason = typeof input._reason === "string" ? input._reason.trim() : "";
      const transitions = {
        open: ["reviewing", "dismissed"],
        reviewing: ["resolved", "dismissed"],
      };
      if (
        !report ||
        report.status !== input._from ||
        !transitions[report.status]?.includes(input._to) ||
        !reason ||
        reason.length > 500
      ) {
        send(400, { message: "invalid report review" });
        return true;
      }
      report.audit.push({
        id: "85000000-0000-4000-8000-" + String(report.audit.length + 1).padStart(12, "0"),
        actor_id: id,
        from_status: report.status,
        to_status: input._to,
        reason,
        created_at: new Date().toISOString(),
      });
      report.status = input._to;
      report.updated_at = new Date().toISOString();
      send(200, true);
      return true;
    }
    if (name === "create_listing_inquiry") {
      const message = typeof input._message === "string" ? input._message.trim() : "";
      if (
        suspended.has(id) ||
        id === agentIds[0] ||
        !rows.some((row) => row.id === input._listing && !hidden.has(row.id))
      ) {
        send(403, { message: "listing unavailable" });
        return true;
      }
      if (message.length < 5 || message.length > 1000 || input._consent !== "inquiry-v1") {
        send(400, { message: "invalid inquiry" });
        return true;
      }
      const own = inquiries.filter((item) => item.consumer_id === id);
      if (
        own.length >= 5 ||
        own.some(
          (item) => item.listing_id === input._listing && ["new", "read"].includes(item.status),
        )
      ) {
        send(400, { message: "inquiry limit" });
        return true;
      }
      const inquiryId = "83000000-0000-4000-8000-" + String(inquiries.length + 1).padStart(12, "0");
      const now = new Date().toISOString();
      inquiries.push({
        id: inquiryId,
        listing_id: input._listing,
        consumer_id: id,
        agent_id: agentIds[0],
        message,
        status: "new",
        created_at: now,
        updated_at: now,
      });
      send(200, inquiryId);
      return true;
    }
    if (name === "my_listing_inquiries") {
      const scope = input._scope;
      if (
        suspended.has(id) ||
        !["consumer", "agent"].includes(scope) ||
        (scope === "agent" && !agentIds.includes(id))
      ) {
        send(403, { message: "inquiry authorization required" });
        return true;
      }
      const own = inquiries
        .filter((item) => (scope === "consumer" ? item.consumer_id : item.agent_id) === id)
        .slice(-50)
        .reverse()
        .map((item) => ({
          id: item.id,
          listing_id: item.listing_id,
          status: item.status,
          message: scope === "agent" && item.status === "withdrawn" ? null : item.message,
          created_at: item.created_at,
          updated_at: item.updated_at,
          listing_visible: !hidden.has(item.listing_id),
        }));
      send(200, { ownerId: id, scope, inquiries: own });
      return true;
    }
    if (name === "update_listing_inquiry") {
      const item = inquiries.find((entry) => entry.id === input._inquiry);
      if (suspended.has(id) || !item || (item.consumer_id !== id && item.agent_id !== id)) {
        send(403, { message: "inquiry unavailable" });
        return true;
      }
      const allowed =
        item.consumer_id === id
          ? item.status !== "withdrawn" && input._to === "withdrawn"
          : (item.status === "new" && ["read", "closed"].includes(input._to)) ||
            (item.status === "read" && input._to === "closed");
      if (item.status !== input._from || !allowed) {
        send(400, { message: "invalid inquiry transition" });
        return true;
      }
      item.status = input._to;
      item.updated_at = new Date().toISOString();
      send(200, true);
      return true;
    }
    if (name === "set_founder_member_status") {
      if (id !== privilegedFounder) {
        send(403, { message: "founder required" });
        return true;
      }
      const current = suspended.has(input._target) ? "suspended" : "active";
      if (
        !ids.includes(input._target) ||
        input._target === id ||
        current !== input._from ||
        !["active", "suspended"].includes(input._to) ||
        current === input._to ||
        !input._reason?.trim()
      ) {
        send(400, { message: "invalid status change" });
        return true;
      }
      if (input._to === "suspended") suspended.add(input._target);
      else suspended.delete(input._target);
      audit.push({
        id: "81000000-0000-4000-8000-" + String(audit.length + 1).padStart(12, "0"),
        actor_id: id,
        target_id: input._target,
        action: input._to === "suspended" ? "suspend_member" : "restore_member",
        reason: input._reason,
        created_at: new Date().toISOString(),
      });
      send(200, true);
      return true;
    }
    if (name === "set_founder_listing_block") {
      if (id !== privilegedFounder) {
        send(403, { message: "founder required" });
        return true;
      }
      const listing = input._listing;
      if (
        !rows.some((row) => row.id === listing) ||
        typeof input._block !== "boolean" ||
        typeof input._reason !== "string" ||
        !input._reason.trim() ||
        input._reason.trim().length > 500
      ) {
        send(400, { message: "invalid moderation" });
        return true;
      }
      const changed = moderationBlocked.has(listing) !== input._block;
      if (changed) {
        if (input._block) {
          moderationBlocked.add(listing);
          moderationUnlisted.add(listing);
          hidden.add(listing);
        } else moderationBlocked.delete(listing);
        moderationAudit.push({
          id: "82000000-0000-4000-8000-" + String(moderationAudit.length + 1).padStart(12, "0"),
          listing_id: listing,
          actor_id: id,
          action: input._block ? "block" : "release",
          reason: input._reason.trim(),
          created_at: new Date().toISOString(),
        });
      }
      send(200, changed);
      return true;
    }
    if (name === "search_founder_operations") {
      if (id !== privilegedFounder) {
        send(403, { message: "founder required" });
        return true;
      }
      const term = typeof input._query === "string" ? input._query.trim().toLowerCase() : "";
      if (term.length < 2 || term.length > 100) {
        send(400, { message: "invalid search" });
        return true;
      }
      const agents = agentIds
        .filter((agent) => agent === term || "ci brokerage".includes(term))
        .slice(0, 20)
        .map((agent) => ({
          id: agent,
          display_name: "CI agent",
          status: suspended.has(agent) ? "suspended" : "active",
          qualification: "approved",
          brokerage_name: "CI brokerage",
          founding_slot: null,
          ends_at: null,
        }));
      const listings = rows
        .filter((row) => row.id === term || row.title.toLowerCase().includes(term))
        .slice(0, 20)
        .map((row) => ({
          id: row.id,
          agent_id: agentIds[0],
          title: row.title,
          city: row.city,
          district: row.district,
          transaction_type: row.transaction_type,
          status: moderationUnlisted.has(row.id) ? "unlisted" : "published",
          visible: !hidden.has(row.id) && !moderationUnlisted.has(row.id),
          blocked: moderationBlocked.has(row.id),
          moderation_audit: moderationAudit
            .filter((entry) => entry.listing_id === row.id)
            .slice(-5)
            .reverse()
            .map(({ id, actor_id, action, reason, created_at }) => ({
              id,
              actor_id,
              action,
              reason,
              created_at,
            })),
        }));
      send(200, { ownerId: id, agents, listings });
      return true;
    }
    if (name === "search_founder_members") {
      if (id !== privilegedFounder) {
        send(403, { message: "founder required" });
        return true;
      }
      const term = typeof input._query === "string" ? input._query.trim().toLowerCase() : "";
      if (term.length < 2 || term.length > 100) {
        send(400, { message: "invalid search" });
        return true;
      }
      const members = ids
        .filter((member) => member === term || "ci member".includes(term))
        .slice(0, 20)
        .map((member) => ({
          id: member,
          display_name: "CI member",
          status: suspended.has(member) ? "suspended" : "active",
          created_at: "2026-01-01T00:00:00Z",
          roles: [
            "consumer",
            ...(admins.has(member) ? ["admin"] : []),
            ...(agentIds.includes(member) ? ["agent"] : []),
          ],
        }));
      send(200, { ownerId: id, members });
      return true;
    }
    if (name === "platform_founder_overview" || name === "manage_platform_admin") {
      if (id !== privilegedFounder) {
        send(403, { message: "founder required" });
        return true;
      }
      if (name === "platform_founder_overview") {
        send(200, {
          ownerId: id,
          members: ids.length,
          activeMembers: ids.length - suspended.size,
          agents: 0,
          admins: admins.size,
          pendingApplications: 0,
          publishedListings: rows.filter((r) => !hidden.has(r.id)).length,
          audit: [...audit].reverse().slice(0, 50),
        });
        return true;
      }
      if (input._target !== target || typeof input._grant !== "boolean" || !input._reason?.trim()) {
        send(400, { message: "invalid admin change" });
        return true;
      }
      const changed = admins.has(target) !== input._grant;
      if (changed) {
        if (input._grant) admins.add(target);
        else admins.delete(target);
        audit.push({
          id: "81000000-0000-4000-8000-" + String(audit.length + 1).padStart(12, "0"),
          actor_id: id,
          target_id: target,
          action: input._grant ? "grant_admin" : "revoke_admin",
          reason: input._reason,
          created_at: new Date().toISOString(),
        });
      }
      send(200, changed);
      return true;
    }
    const valid = rows.some((r) => r.id === input._listing && !hidden.has(r.id));
    if (name === "set_member_favorite") {
      if (input._save && !valid) {
        send(403, { message: "hidden" });
        return true;
      }
      data.member_favorites = data.member_favorites.filter((r) => r.listing_id !== input._listing);
      if (input._save)
        data.member_favorites.push({
          listing_id: input._listing,
          created_at: new Date().toISOString(),
        });
      send(200, input._save);
      return true;
    }
    if (name === "record_member_view") {
      if (!valid) {
        send(403, { message: "hidden" });
        return true;
      }
      data.member_recent_views = data.member_recent_views.filter(
        (r) => r.listing_id !== input._listing,
      );
      data.member_recent_views.push({
        listing_id: input._listing,
        viewed_at: new Date().toISOString(),
      });
      send(200, null);
      return true;
    }
    if (name === "save_member_search") {
      const searchId =
        "72000000-0000-4000-8000-" +
        String(data.member_saved_searches.length + 1).padStart(12, "0");
      data.member_saved_searches.push({
        id: searchId,
        label: input._label,
        transaction_type: input._mode,
        filters: input._filters,
        created_at: new Date().toISOString(),
      });
      send(200, searchId);
      return true;
    }
    send(404, { message: "unsupported RPC" });
    return true;
  }
  if (url.searchParams.get("user_id") !== "eq." + id) {
    send(403, { message: "owner mismatch" });
    return true;
  }
  if (req.method === "DELETE") {
    const filter = url.searchParams.get("id");
    data[name] = filter ? data[name].filter((r) => "eq." + r.id !== filter) : [];
    send(200, []);
    return true;
  }
  result(data[name]);
  return true;
}
