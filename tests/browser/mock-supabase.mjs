import { createServer } from "node:http";
import { memberMock, publicFixtureHomes } from "./member-mock.mjs";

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
    ad_credit:
      n === 2
        ? null
        : {
            agency: "合成經紀業",
            branch: "合成分店",
            permit: "許可字第456號",
            broker: "測試經紀人",
            cert: "簽章字第789號",
            staff: "測試員",
            kind: "不動產經紀營業員",
            number: "測試字第123號",
            franchise: true,
          },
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
const taichungDistricts = [
  ["xitun", "西屯區"],
  ["nantun", "南屯區"],
  ["beitun", "北屯區"],
  ["west", "西區"],
  ["north", "北區"],
  ["taiping", "太平區"],
  ["central", "中區"],
  ["east", "東區"],
  ["south", "南區"],
  ["fengyuan", "豐原區"],
  ["dongshi", "東勢區"],
  ["dajia", "大甲區"],
  ["qingshui", "清水區"],
  ["shalu", "沙鹿區"],
  ["wuqi", "梧棲區"],
  ["houli", "后里區"],
  ["shengang", "神岡區"],
  ["tanzi", "潭子區"],
  ["daya", "大雅區"],
  ["xinshe", "新社區"],
  ["shigang", "石岡區"],
  ["waipu", "外埔區"],
  ["daan", "大安區"],
  ["wuri", "烏日區"],
  ["dadu", "大肚區"],
  ["longjing", "龍井區"],
  ["wufeng", "霧峰區"],
  ["dali", "大里區"],
  ["heping", "和平區"],
];
const districtRows = [];
for (const [index, [, district]] of taichungDistricts.entries()) {
  for (const [mode, transaction_type] of ["sale", "rent"].entries()) {
    for (const [spelling, city] of ["台中市", "臺中市"].entries()) {
      const suffix = String(100 + index * 4 + mode * 2 + spelling).padStart(12, "0");
      districtRows.push({
        ...rows[0],
        id: "12345678-1234-4234-8234-" + suffix,
        title: "CI 區域 " + district + " " + (mode ? "出租" : "出售") + " " + city[0],
        city,
        district,
        transaction_type,
        price_twd: mode ? 20000 + index * 100 : 10000000 + index * 10000,
      });
    }
  }
}
let districtMode = false;
let hidden = new Set();
let unavailable = false;

createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:54321");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Expose-Headers", "Content-Range");
  res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,POST,PATCH,DELETE,OPTIONS");
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  function send(status, data) {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  }
  if (req.method === "OPTIONS") return send(200, {});
  if (await memberMock(req, url, send, rows, hidden, res)) return;
  if (url.pathname === "/__test/reset" && req.method === "POST") {
    hidden = new Set();
    unavailable = false;
    districtMode = false;
    return send(200, {});
  }
  if (url.pathname === "/__test/districts" && req.method === "POST") {
    hidden = new Set();
    unavailable = false;
    districtMode = true;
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
  let result = (districtMode ? districtRows : rows).filter((r) => !hidden.has(r.id));
  if (url.searchParams.has("id")) result.push(...publicFixtureHomes());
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
