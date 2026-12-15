import { createServer } from "node:http";
import { memberMock } from "./member-mock.mjs";

const rows = Array.from({ length: 24 }, (_, index) => {
  const n = index + 1;
  return {
    id: "12345678-1234-4234-8234-" + String(n).padStart(12, "0"),
    title: "CI 合成出售物件 " + String(n).padStart(2, "0"),
    transaction_type: "sale",
    property_type: "apartment",
    city: n === 2 ? "臺中市" : n <= 22 ? "台中市" : "高雄市",
    district: n <= 22 ? "西屯區" : "左營區",
    street_label: "合成路段",
    price_twd: n * 1000000,
    area_ping: 30,
    bedrooms: 3,
    living_rooms: 2,
    bathrooms: 2,
    floor: 2,
    total_floors: 8,
    building_age_years: 5,
    has_parking: false,
    description: "僅供隔離測試使用",
    published_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
});
rows.push({
  ...rows[0],
  id: "12345678-1234-4234-8234-000000000025",
  title: "CI 合成出租物件",
  transaction_type: "rent",
  price_twd: 20000,
});
let hidden = new Set();
let unavailable = false;

createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:54321");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Expose-Headers", "Content-Range");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  function send(status, data) {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  }
  if (req.method === "OPTIONS") return send(200, {});
  if (await memberMock(req, url, send, rows, hidden)) return;
  if (url.pathname === "/__test/reset" && req.method === "POST") {
    hidden = new Set();
    unavailable = false;
    return send(200, {});
  }
  if (url.pathname === "/__test/hide" && req.method === "POST") {
    hidden.add(url.searchParams.get("id"));
    return send(200, {});
  }
  if (url.pathname === "/__test/offline" && req.method === "POST") {
    unavailable = true;
    return send(200, {});
  }
  if (url.pathname !== "/rest/v1/public_property_listings" || req.method !== "GET") {
    return send(404, { message: "Unsupported mock endpoint" });
  }
  if (unavailable) return send(503, { message: "Synthetic outage" });
  let result = rows.filter((r) => !hidden.has(r.id));
  for (const [key, value] of url.searchParams) {
    if (!Object.hasOwn(rows[0], key)) continue;
    const dot = value.indexOf(".");
    const op = value.slice(0, dot);
    const val = value.slice(dot + 1);
    result = result.filter((r) => {
      if (op === "eq") return String(r[key]) === val;
      if (op === "in") return val.slice(1, -1).split(",").includes(String(r[key]));
      if (op === "gte") return Number(r[key]) >= Number(val);
      if (op === "lte") return Number(r[key]) <= Number(val);
      if (op === "ilike") return String(r[key]).includes(val.replace(/^%|%$/g, ""));
      return false;
    });
  }
  const order = (url.searchParams.get("order") || "id.asc").split(",");
  result.sort((a, b) => {
    for (const rule of order) {
      const [key, direction] = rule.split(".");
      const cmp = a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0;
      if (cmp) return direction === "desc" ? -cmp : cmp;
    }
    return 0;
  });
  const count = result.length;
  const offset = Number(url.searchParams.get("offset") || 0);
  const limit = Number(url.searchParams.get("limit") || count);
  result = result.slice(offset, offset + limit);
  res.setHeader(
    "Content-Range",
    result.length ? offset + "-" + (offset + result.length - 1) + "/" + count : "*/" + count,
  );
  if ((req.headers.accept || "").includes("vnd.pgrst.object")) {
    if (result.length === 1) return send(200, result[0]);
    return send(406, {
      code: "PGRST116",
      message: "Cannot coerce result",
      details: "The result contains 0 rows",
    });
  }
  return send(200, result);
}).listen(54321, "127.0.0.1");
