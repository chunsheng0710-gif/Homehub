import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const handlers = new Map();
const origin = "https://app.example.test";
let network = 0;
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
  "/property/01234567-89ab-4cde-8012-123456789abc",
]) {
  const response = await simulate(path);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const html = await response.text();
  assert.match(html, /暫時無法連線/);
  assert.doesNotMatch(html, /sentinel|01234567/);
}
assert.equal(network, 6);
for (const from of ["https://outside.example.test", origin]) {
  handlers.get("message")({ origin: from, data: "ACTIVATE_UPDATE", waitUntil() {} });
  assert.equal(activated, Number(from === origin));
}
console.log(
  "PASS: offline response excludes accounts, private URLs, credentials and cross-origin updates",
);
