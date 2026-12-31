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
    if (url.pathname !== "/rest/v1/buyer_plan_documents") {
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
    let rows = [...plans.values()].filter((r) => r.user_id === uid);
    for (const key of ["id", "user_id", "version"]) {
      const f = url.searchParams.get(key);
      if (f?.startsWith("eq.")) rows = rows.filter((x) => String(x[key]) === f.slice(3));
    }
    let data = rows;
    if (req.method === "POST") {
      const v = JSON.parse(body.toString());
      if (v.user_id !== uid || rows.length >= 20) return send(403, { message: "owner or quota" });
      const row = { id: randomUUID(), user_id: uid, payload: v.payload, version: 1 };
      plans.set(row.id, row);
      data = [row];
    } else if (req.method === "PATCH") {
      const v = JSON.parse(body.toString());
      if (v.user_id || v.id || rows.some((x) => v.version !== x.version + 1))
        return send(403, { message: "ownership or version" });
      data = rows.map((row) => ({ ...row, payload: v.payload, version: v.version }));
      data.forEach((row) => plans.set(row.id, row));
    } else if (req.method === "DELETE") {
      rows.forEach((row) => plans.delete(row.id));
    }
    const selected = url.searchParams.get("select")?.split(",");
    const result = selected
      ? data.map((row) => Object.fromEntries(selected.map((k) => [k, row[k]])))
      : data;
    if (req.headers.accept?.includes("vnd.pgrst.object")) {
      return result.length === 1
        ? send(200, result[0])
        : send(406, {
            code: "PGRST116",
            details: "The result contains 0 rows",
            message: "Cannot coerce result",
          });
    }
    return send(200, result);
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ message: String(e) }));
  }
}).listen(54322, "127.0.0.1");
