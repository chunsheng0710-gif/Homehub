import { createHmac } from "node:crypto";
import { agentProMock, resetAgentPro } from "./agent-pro-mock.mjs";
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
const state = new Map();
let listingFixture = false;
let qualificationFixture = false;
let application = null;
const qualificationReviews = [];
let listingExpired = false;
const privateListings = [];
const privateAddresses = new Map();
const heifChecks = [];
const heifListing = "85000000-0000-4000-8000-000000000999";
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
function token(id, aal = id === founder ? "aal2" : "aal1") {
  const body =
    b64({ alg: "HS256", typ: "JWT" }) +
    "." +
    b64({
      sub: id,
      aal,
      aud: "authenticated",
      role: "authenticated",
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
export async function memberMock(req, url, send, rows, hidden, res) {
  const path = url.pathname;
  if (path === "/__test/qualification-fixture" && req.method === "POST") {
    qualificationFixture = true;
    send(200, {});
    return true;
  }
  if (path === "/__test/heif-fixture" && req.method === "POST") {
    listingFixture = true;
    heifChecks.length = 0;
    privateListings.push({
      ...rows[0],
      id: heifListing,
      agent_id: agentIds[0],
      status: "draft",
      title: "CI HEIF draft",
    });
    send(200, {});
    return true;
  }
  if (path === "/__test/heif-checks" && req.method === "GET") {
    send(200, heifChecks);
    return true;
  }
  if (path === "/__test/listing-fixture" && req.method === "POST") {
    listingFixture = true;
    listingExpired = url.searchParams.get("expired") === "1";
    send(200, {});
    return true;
  }
  if (path === "/__test/member-reset" && req.method === "POST") {
    state.clear();
    listingFixture = false;
    qualificationFixture = false;
    application = null;
    qualificationReviews.length = 0;
    listingExpired = false;
    privateListings.length = 0;
    heifChecks.length = 0;
    privateAddresses.clear();
    resetAgentPro();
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
    send(200, {});
    return true;
  }
  if (path === "/__test/session" && req.method === "GET") {
    const member = url.searchParams.get("member");
    const selected = {
      a: ids[0],
      b: ids[1],
      founder,
      admin: ordinaryAdmin,
      target,
      agent: agentIds[0],
      otherAgent: agentIds[1],
    }[member];
    const aal = url.searchParams.get("aal") === "aal1" ? "aal1" : undefined;
    send(200, session(selected ?? ids[0], aal));
    return true;
  }
  if (path === "/auth/v1/.well-known/jwks.json") {
    send(200, { keys: [] });
    return true;
  }
  const id = owner(req);
  // Only inspect assurance after validating the synthetic JWT signature.
  const aal = id
    ? JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url")).aal
    : null;
  const authorizedFounder = aal === "aal2" && !suspended.has(id) ? founder : null;
  if (path === "/auth/v1/user") {
    send(id ? 200 : 401, id ? user(id) : { message: "unauthorized" });
    return true;
  }
  if (path === "/auth/v1/logout") {
    send(200, {});
    return true;
  }
  if (
    await agentProMock(req, url, send, res, {
      id,
      founder,
      authorizedFounder,
      agentIds,
      suspended,
      listingFixture,
    })
  )
    return true;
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
  if (listingFixture && ["property_listings", "property_listing_addresses"].includes(name)) {
    if (!id || !agentIds.includes(id)) {
      send(403, { message: "agent required" });
      return true;
    }
    let own = privateListings.filter((row) => row.agent_id === id);
    for (const key of ["id", "status", "agent_id"]) {
      const filter = url.searchParams.get(key);
      if (filter?.startsWith("eq.")) own = own.filter((row) => row[key] === filter.slice(3));
      if (filter?.startsWith("in.")) {
        own = own.filter((row) => filter.slice(4, -1).split(",").includes(row[key]));
      }
    }
    if (name === "property_listing_addresses") {
      own = own.filter((row) => "eq." + row.id === url.searchParams.get("listing_id"));
      own = own.map((row) => ({ exact_address: privateAddresses.get(row.id) }));
    }
    res.setHeader("Content-Range", own.length ? "0-" + (own.length - 1) + "/" + own.length : "*/0");
    send(200, (req.headers.accept || "").includes("vnd.pgrst.object") ? own[0] : own);
    return true;
  }
  if (listingFixture && name === "listing_photos") {
    const batch = url.searchParams.get("listing_id");
    if (batch?.startsWith("in.(") && name === "listing_photos") {
      const ids = batch.slice(4, -1).split(",");
      if (
        !ids.every((lid) => privateListings.some((row) => row.id === lid && row.agent_id === id))
      ) {
        send(403, { message: "photo ownership required" });
        return true;
      }
      res.setHeader("Content-Range", "*/0");
      send(200, []);
      return true;
    }
    const listing = url.searchParams.get("listing_id")?.slice(3);
    const allowed = privateListings.some((row) => row.id === listing && row.agent_id === id);
    send(allowed ? 200 : 403, allowed ? [] : { message: "photo ownership required" });
    return true;
  }
  if (!tables.includes(name) && !path.startsWith("/rest/v1/rpc/")) return false;
  if (!id) {
    send(401, { message: "unauthorized" });
    return true;
  }
  if (subscriptionRead(name, id, authorizedFounder, req, url, send)) return true;
  if (billingRead(name, id, authorizedFounder, send)) return true;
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
      ...(agentIds.includes(id) ||
      (qualificationFixture && application?.user_id === id && application.status === "approved")
        ? [{ role: "agent" }]
        : []),
    ]);
    return true;
  }
  if (
    ["agent_applications", "agent_application_reviews", "founding_agent_benefits"].includes(name)
  ) {
    if (qualificationFixture) {
      const own =
        application && (application.user_id === id || admins.has(id) || id === authorizedFounder);
      const userFilter = url.searchParams.get("user_id");
      const matchesUser = !userFilter || userFilter === "eq." + application?.user_id;
      if (name === "agent_applications" && req.method === "POST") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const input = JSON.parse(raw);
        if (id !== ids[0] || input.user_id !== id || application) {
          send(403, { message: "application denied" });
          return true;
        }
        application = {
          ...input,
          id: "86000000-0000-4000-8000-000000000001",
          updated_at: new Date().toISOString(),
          status: "pending",
          created_at: new Date().toISOString(),
        };
        send(201, {});
        return true;
      }
      if (name === "agent_applications") result(own && matchesUser ? [application] : []);
      else if (name === "agent_application_reviews") result(own ? qualificationReviews : []);
      else if (own && matchesUser && application.status === "approved") {
        result([
          {
            user_id: application.user_id,
            founding_slot: 1,
            free_days: 90,
            max_concurrent_listings: 15,
            ends_at: new Date(Date.now() + 90 * 86400000).toISOString(),
          },
        ]);
      } else result([]);
      return true;
    }
    if (listingFixture && agentIds.includes(id) && name === "agent_applications") {
      result([{ user_id: id, status: "approved" }]);
    } else if (listingFixture && id === agentIds[0] && name === "founding_agent_benefits") {
      result([
        {
          user_id: id,
          founding_slot: 1,
          max_concurrent_listings: 15,
          starts_at: new Date(Date.now() - (listingExpired ? 91 : 1) * 86400000).toISOString(),
          ends_at: new Date(Date.now() + (listingExpired ? -1 : 89) * 86400000).toISOString(),
        },
      ]);
    } else result([]);
    return true;
  }
  if (path.startsWith("/rest/v1/rpc/")) {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const input = JSON.parse(raw || "{}");
    if (name === "can_manage_listing_photos") {
      const allowed =
        listingFixture &&
        !suspended.has(id) &&
        privateListings.some(
          (row) => row.id === input._listing && row.agent_id === id && row.status !== "published",
        );
      if (input._listing === heifListing) heifChecks.push({ id, allowed });
      send(200, allowed);
      return true;
    }
    if (qualificationFixture && name === "av_reopen_agent") {
      if (
        !id ||
        id !== authorizedFounder ||
        application?.status !== "approved" ||
        application.id !== input._id ||
        application.updated_at !== input._version ||
        !input._reason?.trim()
      ) {
        send(403, { message: "return denied" });
        return true;
      }
      application.updated_at = new Date().toISOString();
      application.status = "needs_revision";
      qualificationReviews.unshift({
        id: String(qualificationReviews.length + 1),
        application_id: application.id,
        reviewer_id: id,
        from_status: "approved",
        to_status: "needs_revision",
        note: input._reason,
        created_at: application.updated_at,
      });
      send(200, true);
      return true;
    }
    if (qualificationFixture && name === "resubmit_agent_application_v2") {
      if (application?.user_id !== id || application.status !== "needs_revision") {
        send(403, { message: "resubmit denied" });
        return true;
      }
      for (const key of Object.keys(input)) application[key.slice(1)] = input[key];
      application.updated_at = new Date().toISOString();
      application.status = "pending";
      send(200, true);
      return true;
    }
    if (
      qualificationFixture &&
      ["review_agent_application", "review_agent_checked"].includes(name)
    ) {
      if (name === "review_agent_checked") {
        if (
          application?.updated_at !== input._version ||
          (input._decision === "approved" &&
            (!input._business ||
              !input._permit ||
              !input._employment ||
              !input._credential ||
              !input._evidence ||
              !input._license ||
              !input._until))
        ) {
          send(403, { message: "missing verification" });
          return true;
        }
        input._application_id = input._id;
        input._new_status = input._decision;
      }
      if (
        (!admins.has(id) && id !== authorizedFounder) ||
        !application ||
        application.user_id === id ||
        application.id !== input._application_id ||
        application.status !== "pending" ||
        !["approved", "needs_revision"].includes(input._new_status)
      ) {
        send(403, { message: "review denied" });
        return true;
      }
      qualificationReviews.push({
        id: String(qualificationReviews.length + 1),
        application_id: application.id,
        reviewer_id: id,
        from_status: application.status,
        to_status: input._new_status,
        note: input._note,
        created_at: new Date().toISOString(),
      });
      application.status = input._new_status;
      send(200, true);
      return true;
    }
    if (
      listingFixture &&
      ["save_listing_draft", "set_listing_publication", "av_ad_publish"].includes(name)
    ) {
      const existing = privateListings.find((row) => row.id === input._listing_id);
      if (
        !agentIds.includes(id) ||
        suspended.has(id) ||
        (input._listing_id && existing?.agent_id !== id)
      ) {
        send(403, { message: "agent ownership required" });
        return true;
      }
      if (name === "save_listing_draft") {
        if (existing?.status === "published") {
          send(403, { message: "published" });
          return true;
        }
        const row = existing ?? {
          id: "85000000-0000-4000-8000-" + String(privateListings.length + 1).padStart(12, "0"),
          agent_id: id,
          status: "draft",
        };
        Object.assign(row, input._fields, { updated_at: new Date().toISOString() });
        privateAddresses.set(row.id, input._exact_address);
        if (!existing) privateListings.push(row);
        send(200, row.id);
      } else {
        if (name === "av_ad_publish") {
          if (
            input._rights !== "mandate-signed-ad-v2" ||
            input._expected !== id ||
            input._version !== existing?.updated_at ||
            existing?.status === "published"
          ) {
            send(403, { message: "listing rights required" });
            return true;
          }
          input._publish = true;
        } else if (input._publish !== false) {
          send(403, { message: "old publish disabled" });
          return true;
        }
        if (
          !existing ||
          (input._publish &&
            (listingExpired ||
              id !== agentIds[0] ||
              privateListings.filter((row) => row.agent_id === id && row.status === "published")
                .length >= 15))
        ) {
          send(403, { message: "quota" });
          return true;
        }
        existing.status = input._publish ? "published" : "unlisted";
        existing.ad_credit = input._publish
          ? {
              agency: "合成經紀業",
              branch: "合成分店",
              permit: "許可字第456號",
              broker: "測試員",
              cert: "合成字第123號",
              staff: "測試員",
              kind: "不動產經紀人",
              number: "合成字第123號",
              franchise: false,
            }
          : null;
        send(200, true);
      }
      return true;
    }
    if (subscriptionRpc(name, id, authorizedFounder, input, send)) return true;
    if (billingWrite(name, id, authorizedFounder, input, send)) return true;
    if (name === "current_platform_founder") {
      send(200, id === authorizedFounder);
      return true;
    }
    if (name === "has_role") {
      send(
        200,
        input._user_id === id &&
          ((input._role === "admin" && admins.has(id)) ||
            (listingFixture && input._role === "agent" && agentIds.includes(id))),
      );
      return true;
    }
    if (input._expected !== id) {
      send(403, { message: "owner mismatch" });
      return true;
    }
    if (name === "change_viewing") {
      const item = inquiries.find((i) => i.id === input._inquiry);
      const b = item?.booking;
      if (
        !b ||
        b.revision !== input._revision ||
        suspended.has(id) ||
        item.status === "withdrawn"
      ) {
        send(403, {});
        return true;
      }
      if (id === item.agent_id && input._action === "confirm" && b.status === "requested")
        b.status = "confirmed";
      else if (id === item.agent_id && input._action === "propose") {
        b.nextDay = input._date;
        b.nextSlot = input._slot;
        if (b.status !== "confirmed") b.status = "proposed";
      } else if (id === item.consumer_id && input._action === "accept" && b.nextDay) {
        b.day = b.nextDay;
        b.slot = b.nextSlot;
        b.nextDay = null;
        b.nextSlot = null;
        b.status = "confirmed";
      } else {
        send(403, {});
        return true;
      }
      b.revision++;
      send(200, true);
      return true;
    }
    if (name === "create_listing_inquiry" || name === "create_viewing_request") {
      if (name === "create_viewing_request")
        input._message = "看房申請，請以看房行事曆的時段與狀態為準。";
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
        ...(name === "create_viewing_request"
          ? {
              booking: {
                day: input._date,
                slot: input._slot,
                status: "requested",
                nextDay: null,
                nextSlot: null,
                revision: 0,
              },
            }
          : {}),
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
    if (name === "my_listing_inquiries" || name === "my_viewing_inquiries") {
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
          ...(item.booking && item.status !== "withdrawn" ? { booking: item.booking } : {}),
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
      if (id !== authorizedFounder) {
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
      if (id !== authorizedFounder) {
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
      if (id !== authorizedFounder) {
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
      if (id !== authorizedFounder) {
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
    if (
      name === "platform_founder_overview" ||
      name === "founder_viewing_overview" ||
      name === "manage_platform_admin"
    ) {
      if (id !== authorizedFounder) {
        send(403, { message: "founder required" });
        return true;
      }
      if (name === "platform_founder_overview" || name === "founder_viewing_overview") {
        send(200, {
          ownerId: id,
          members: ids.length,
          activeMembers: ids.length - suspended.size,
          agents: 0,
          admins: admins.size,
          pendingApplications: 0,
          ...(name === "founder_viewing_overview"
            ? {
                viewing: {
                  inquiries: inquiries.filter((i) => i.status !== "withdrawn").length,
                  requested: inquiries.filter((i) => i.status !== "withdrawn" && i.booking).length,
                  confirmed: inquiries.filter(
                    (i) => i.status !== "withdrawn" && i.booking?.status === "confirmed",
                  ).length,
                },
              }
            : {}),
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

export function publicFixtureHomes() {
  return privateListings
    .filter((h) => listingFixture && h.status === "published")
    .map((h) =>
      Object.fromEntries(
        [
          "id",
          "ad_credit",
          "city",
          "district",
          "title",
          "transaction_type",
          "price_twd",
          "area_ping",
          "bedrooms",
          "living_rooms",
          "bathrooms",
          "building_age_years",
          "has_parking",
          "updated_at",
        ].map((k) => [k, h[k] ?? null]),
      ),
    );
}
