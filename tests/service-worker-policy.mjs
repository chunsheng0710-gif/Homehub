import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const handlers = new Map();
const origin = "https://app.example.test";
let network = 0;
let upstream;
let activated = 0;
runInNewContext(readFileSync("public/sw.js", "utf8"), {
  self: {
    location: { origin },
    addEventListener: (name, callback) => handlers.set(name, callback),
    skipWaiting() {
      activated++;
      return Promise.resolve();
    },
  },
  URL,
  Response,
  fetch() {
    network++;
    if (upstream) return Promise.resolve(upstream);
    return Promise.reject(new Error("Disconnected"));
  },
});
function simulate(path, options = {}) {
  let output;
  handlers.get("fetch")({
    request: {
      method: "GET",
      mode: "navigate",
      headers: new Headers(),
      url: new URL(path, origin).href,
      ...options,
    },
    respondWith(value) {
      output = value;
    },
  });
  return output;
}
for (const path of [
  "/?view=account",
  "/?view=market&view=loan",
  "/?view=loan&code=secret",
  "/buy?view=market",
  "/account",
  "/agent",
  "/admin",
  "/login",
  "/auth",
  "/reset-password",
  "/api/photos",
  "/storage/private",
  "/?code=secret",
  "/buy?access_token=secret",
  "/rent?city=A&token=B",
  "/market-report?token=secret",
  "/market-report/private",
  "https://outside.example.test/buy",
]) {
  assert.equal(simulate(path), undefined, path);
}
for (const settings of [
  { method: "POST" },
  { mode: "cors" },
  { headers: new Headers({ Authorization: "Bearer fixture" }) },
])
  assert.equal(simulate("/buy", settings), undefined);
assert.equal(network, 0);
for (const path of [
  "/",
  "/?view=market&district=sentinel",
  "/?view=loan",
  "/rent",
  "/buy?q=sentinel",
  "/market-report",
  "/market-report/%E5%8F%B0%E4%B8%AD%E5%B8%82",
  "/property/01234567-89ab-4cde-8012-123456789abc",
]) {
  const response = await simulate(path);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const html = await response.text();
  assert.match(html, /暫時無法連線/);
  assert.doesNotMatch(html, /sentinel|01234567/);
}
assert.equal(network, 8);
for (const from of ["https://outside.example.test", origin]) {
  handlers.get("message")({ origin: from, data: "ACTIVATE_UPDATE", waitUntil() {} });
  assert.equal(activated, Number(from === origin));
}
console.log(
  "PASS: offline response excludes accounts, private URLs, credentials and cross-origin updates",
);

for (const status of [200, 401, 403, 404, 429, 500, 502, 503, 504]) {
  upstream = new Response("upstream", { status });
  const reply = await simulate("/buy?q=sentinel");
  assert.equal(reply.status, status);
  if ([502, 503, 504].includes(status)) {
    assert.equal(reply.headers.get("cache-control"), "no-store");
    const body = await reply.text();
    assert.match(body, /服務暫時無法使用/);
    assert.doesNotMatch(body, /sentinel|upstream/);
    assert.match(reply.headers.get("content-security-policy"), /default-src 'none'/);
  } else assert.equal(reply, upstream);
}
assert.equal(network, 17);
console.log("PASS public gateway failures retain HTTP status without automatic retries");
