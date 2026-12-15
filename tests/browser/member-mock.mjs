import { createHmac } from "node:crypto";

const ids = ["70000000-0000-4000-8000-000000000001", "70000000-0000-4000-8000-000000000002"];
const state = new Map();
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
function token(id) {
  const body =
    b64({ alg: "HS256", typ: "JWT" }) +
    "." +
    b64({
      sub: id,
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
function session(id) {
  return {
    access_token: token(id),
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
    send(200, {});
    return true;
  }
  if (path === "/__test/session" && req.method === "GET") {
    send(200, session(ids[url.searchParams.get("member") === "b" ? 1 : 0]));
    return true;
  }
  if (path === "/auth/v1/.well-known/jwks.json") {
    send(200, { keys: [] });
    return true;
  }
  const id = owner(req);
  if (path === "/auth/v1/user") {
    send(id ? 200 : 401, id ? user(id) : { message: "unauthorized" });
    return true;
  }
  if (path === "/auth/v1/logout") {
    send(200, {});
    return true;
  }
  const tables = [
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
    result([{ ...user(id), display_name: "CI member", status: "active" }]);
    return true;
  }
  if (name === "user_roles") {
    result([{ role: "consumer" }]);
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
    if (input._expected !== id) {
      send(403, { message: "owner mismatch" });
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
