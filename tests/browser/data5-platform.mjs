import assert from "node:assert/strict";
import { chromium } from "playwright";
const base = process.env.DATA5_TEST_BASE || "http://127.0.0.1:5174";
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const path = "/market-report/" + encodeURIComponent("台中市") + "/" + encodeURIComponent("西屯區");
const browser = await chromium.launch({
  headless: true,
  ...(process.env.DATA5_CHROMIUM ? { executablePath: process.env.DATA5_CHROMIUM } : {}),
  args: ["--no-sandbox"],
});
try {
  const context = await browser.newContext();
  // External services never contacted; only disposable local mock/backend.
  await context.route("**/*", (route) =>
    route
      .request()
      .url()
      .startsWith(base + "/") || route.request().url().startsWith("http://127.0.0.1:54321/")
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const start = performance.now();
    const resp = await page.goto(base + path, { waitUntil: "domcontentloaded" });
    assert.equal(resp.status(), 200);
    assert.equal(await page.locator("h1").innerText(), "台中市西屯區住宅成交行情");
    assert.equal(await page.locator('script[type="application/ld+json"]').count(), 1);
    assert.equal(await page.locator("tbody tr").count(), 15);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      "overflow at " + width,
    );
    console.log("PASS market report", width, "px", Math.round(performance.now() - start), "ms");
  }
  const map = await context.request.get(base + "/sitemap.xml");
  assert.equal(map.status(), 200);
  const xml = await map.text();
  assert.match(xml, /market-report\//);
  assert.doesNotMatch(xml, /\/property\/|\/account/);
  console.log("Candidate sitemap URLs:", (xml.match(/<loc>/g) || []).length);
  const wrong = await context.request.get(
    base + "/market-report/" + encodeURIComponent("嘉義市") + "/" + encodeURIComponent("東區"),
  );
  assert.equal(wrong.status(), 404);
  assert.match(wrong.headers()["x-robots-tag"], /noindex/);
  assert.equal((await context.request.get(base + "/api/data5/readiness")).status(), 200);
  assert.equal(
    (await context.request.post(base + "/api/data5/analytics", { data: {} })).status(),
    503,
  );
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const home = await page.goto(base + "/", { waitUntil: "domcontentloaded" });
    assert.equal(home.status(), 200);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      "home overflow at " + width,
    );
    const buy = await page.goto(base + "/buy", { waitUntil: "domcontentloaded" });
    assert.equal(buy.status(), 200);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      "buy overflow at " + width,
    );
  }
  console.log("PASS local homepage and buy view 320/390/768/1440px");
} finally {
  await browser.close();
}
