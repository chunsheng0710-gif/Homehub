import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
// Chromium's tab offline emulation does not always disconnect a running worker.
// Use the exact production response in a closed loop with physical socket loss.
async function testDisconnect(browser, request, base) {
  const script = await request.get(base + "/sw.js");
  assert.equal(script.status(), 200);
  const bytes = await script.body();
  const type = script.headers()["content-type"];
  assert.match(type, /javascript/);
  let cut = false;
  const server = createServer((req, res) => {
    if (cut) {
      req.socket.destroy();
      return;
    }
    res.writeHead(200, {
      "Content-Type": req.url === "/sw.js" ? type : "text/html",
      "Cache-Control": "no-store",
    });
    res.end(req.url === "/sw.js" ? bytes : "<h1>Connected</h1>");
  });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
    const host = "http://127.0.0.1:" + server.address().port;
    const tab = await ctx.newPage();
    await tab.goto(host + "/");
    await tab.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller)
        await new Promise((resolve) =>
          navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
        );
    });
    for (const path of ["/buy?district=X", "/?view=market&district=X", "/?view=loan"]) {
      cut = true;
      const down = await tab.goto(host + path, { waitUntil: "domcontentloaded" });
      assert.equal(down.status(), 503);
      assert.equal(down.fromServiceWorker(), true);
      await tab.getByRole("heading", { name: "暫時無法連線" }).waitFor();
      assert.deepEqual(await tab.evaluate(() => caches.keys()), []);
      cut = false;
      await tab.getByRole("link", { name: "重新載入" }).click();
      await tab.getByRole("heading", { name: "Connected" }).waitFor();
      assert.equal(tab.url(), host + path);
    }
  } finally {
    await ctx.close();
    server.close();
    server.closeAllConnections();
  }
}

async function checkLogin(browser, engine, base) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  await ctx.route("**/*", (route) =>
    [base, "http://127.0.0.1:54321"].includes(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 150)));
  for (const path of ["/account", "/login", "/account", "/account"]) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.waitForURL(base + "/login");
    const field = page.locator("input[type=email]").first();
    await field.fill("isolated@example.test");
    await field.press("Home");
    await page.waitForTimeout(300);
    assert.ok(await field.evaluate((el) => el === document.activeElement));
    await page.keyboard.insertText("x");
    assert.deepEqual(await field.evaluate((el) => [el.value, el === document.activeElement]), [
      "xisolated@example.test",
      true,
    ]);
    assert.equal(await page.locator("input[type=file]").count(), 0);
  }
  await page.goto(base + "/buy");
  const buy = page.getByRole("heading", { name: "買屋", exact: true });
  // The heading renders before the listings request finishes. Let the request settle before leaving.
  const result = page.getByText("CI 合成出售物件 01", { exact: true });
  await buy.waitFor();
  await result.waitFor();
  await page.goto(base + "/account");
  await page.waitForURL(base + "/login");
  await page.locator("input[type=email]").first().waitFor();
  await page.goBack();
  await page.waitForURL(base + "/buy");
  await buy.waitFor();
  await result.waitFor();
  await page.getByRole("button", { name: "篩選", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log("PASS: anonymous account redirect, login focus and cursor " + engine.name());
}

const base = "http://127.0.0.1:5174";
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: "dark",
      reducedMotion: "reduce",
    });
    await context.route("**/*", (route) =>
      ["http://127.0.0.1:5174", "http://127.0.0.1:54321"].includes(
        new URL(route.request().url()).origin,
      )
        ? route.continue()
        : route.abort(),
    );
    const page = await context.newPage();
    await page.goto(base + "/", { waitUntil: "domcontentloaded" });
    await page.locator("html.dark").waitFor({ state: "attached" });
    assert.equal(
      await page.locator('link[rel="manifest"]').getAttribute("href"),
      "/manifest.webmanifest",
    );
    const manifest = await (await context.request.get(base + "/manifest.webmanifest")).json();
    assert.equal(manifest.display, "standalone");
    assert.deepEqual(
      manifest.shortcuts.map((item) => item.url),
      ["/buy", "/rent", "/?view=market", "/?view=loan"],
    );
    assert.equal(manifest.start_url, "/");
    for (const size of [180, 192, 512]) {
      const response = await context.request.get(base + "/app-" + size + ".png");
      const bytes = await response.body();
      assert.equal(bytes.readUInt32BE(16), size);
      assert.equal(bytes.readUInt32BE(20), size);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.locator("html.dark").waitFor({ state: "detached" });
    await page.getByText("將寓序里加入主畫面", { exact: false }).first().click();
    await page.getByText(/iPhone：用 Safari/).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (engine === chromium) {
      for (let i = 0; i < 100; i++) {
        if (
          await page.evaluate(() =>
            navigator.serviceWorker.controller?.scriptURL.endsWith("/sw.js"),
          )
        )
          break;
        await page.waitForTimeout(150);
      }
      assert.equal(
        await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL),
        base + "/sw.js",
      );
      await context.unrouteAll();
      await context.setOffline(true);
      await page.getByText(/網路中斷，請連線/).waitFor();
      assert.deepEqual(await page.evaluate(() => caches.keys()), []);
      await context.route("**/*", (route) =>
        ["http://127.0.0.1:5174", "http://127.0.0.1:54321"].includes(
          new URL(route.request().url()).origin,
        )
          ? route.continue()
          : route.abort(),
      );
      await context.setOffline(false);
      await page.getByText(/網路中斷，請連線/).waitFor({ state: "hidden" });
      await testDisconnect(browser, context.request, base);
      await page.goto(base + "/rent", { waitUntil: "domcontentloaded" });
      await page.getByRole("navigation", { name: "底部選單" }).waitFor();
    }
    await checkLogin(browser, engine, base);
    console.log("PASS: PWA manifest, icons, theme, installation " + engine.name());
  } finally {
    await browser.close();
  }
}
