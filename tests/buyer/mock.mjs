// Test-only proxy extending the existing fixture server on 54321. Never accepts external URLs.
import { createServer } from "node:http";
import { createHmac, randomUUID } from "node:crypto";
const plans = new Map();
const base = "http://127.0.0.1:54321";
function owner(req) {
  const jwt = req.headers.authorization?.slice(7);
  if (!jwt) return null;
  try {
    const [header, body, sig] = jwt.split(".");
    const expected = createHmac("sha256", "local-ci-only")
      .update(header + "." + body)
      .digest("base64url");
    const decoded = JSON.parse(Buffer.from(body, "base64url"));
    return expected === sig && decoded.exp > Date.now() / 1000 ? decoded.sub : null;
  } catch {
    return null;
  }
}
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, base);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,POST,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "Content-Range");
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    const send = (status, data) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    if (req.method === "OPTIONS") return send(200, {});
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    if (url.pathname !== "/rest/v1/rpc/av_my_plans") {
      const headers = { ...req.headers };
      delete headers.host;
      delete headers["content-length"];
      const r = await fetch(base + url.pathname + url.search, {
        method: req.method,
        headers,
        ...(body.length ? { body } : {}),
      });
      res.statusCode = r.status;
      for (const [k, v] of r.headers)
        if (!["content-encoding", "content-length", "transfer-encoding"].includes(k))
          res.setHeader(k, v);
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    const uid = owner(req);
    if (!uid) return send(401, { message: "unauthorized" });
    const { _owner, _action: a } = JSON.parse(body.toString());
    if (_owner !== uid) return send(403, { message: "owner" });
    if (a.op === "create") {
      const id = randomUUID();
      plans.set(id, { id, user_id: uid, payload: a.payload, version: 1 });
    } else if (a.op === "update" || a.op === "delete") {
      const row = plans.get(a.id);
      if (!row || row.user_id !== uid || a.version !== row.version)
        return send(403, { message: "version" });
      if (a.op === "delete") plans.delete(a.id);
      else plans.set(a.id, { ...row, payload: a.payload, version: a.version + 1 });
    }
    return send(
      200,
      [...plans.values()]
        .filter((r) => r.user_id === uid)
        .map(({ id, payload, version }) => ({ id, payload, version })),
    );
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ message: String(e) }));
  }
}).listen(54322, "127.0.0.1");
