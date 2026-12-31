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
  await page.goto(base + "/");
  const city = page.getByRole("combobox", { name: "探索城市" });
  await city.waitFor();
  assert.deepEqual(
    await city.evaluate((el) => {
      const style = getComputedStyle(el);
      return [
        style.appearance,
        style.color,
        style.backgroundColor,
        el.getBoundingClientRect().height >= 44,
      ];
    }),
    ["none", "rgb(255, 255, 255)", "rgb(21, 54, 84)", true],
  );
  const sort = page.getByRole("combobox", { name: "首頁物件排序" });
  for (const order of ["price", "area", "latest"]) {
    await sort.selectOption(order);
    assert.equal(await sort.inputValue(), order);
  }
  const feed = page.getByRole("group", { name: "首頁房源類型" });
  const next = page.getByRole("button", { name: "出售下一間" });
  const rail = page.locator(".res-feed > .grid").first();
  // Poll in Node. Older Playwright waitForFunction evaluates strings under page CSP.
  async function waitScroll(test) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (test(await rail.evaluate((el) => el.scrollLeft))) return;
      await page.waitForTimeout(50);
    }
    assert.fail("Listing carousel failed to move");
  }
  await next.click();
  await waitScroll((left) => left > 180);
  const previous = page.getByRole("button", { name: "出售上一間" });
  await previous.click();
  await waitScroll((left) => left === 0);
  assert.ok(await previous.isDisabled());
  await feed.getByRole("button", { name: "出租" }).click();
  await page.getByRole("heading", { name: "最新出租物件" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "最新出售物件" }).count(), 0);
  await feed.getByRole("button", { name: "出售" }).click();
  await page.getByRole("heading", { name: "最新出售物件" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "最新出租物件" }).count(), 0);
  const api = "http://127.0.0.1:54321";
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await fetch(api + "/__test/listing-fixture", { method: "POST" });
  const member = "agent";

  const session = await (await fetch(api + "/__test/session?member=" + member)).json();
  await page.route(
    base + "/__fixture-login",
    (route) => route.fulfill({ contentType: "text/html", body: "<title>fixture</title>" }),
    { times: 1 },
  );
  await page.goto(base + "/__fixture-login");
  await page.evaluate((s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)), session);
  await page.goto(base + "/account");
  await page.getByRole("heading", { name: "會員中心", exact: true }).waitFor();

  await page.getByRole("link", { name: "刊登物件", exact: true }).click();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const title = page.getByLabel("物件標題");
  await page.getByLabel("先選相簿照片").setInputFiles({
    name: "local.png",
    mimeType: "image/png",
    buffer: Buffer.from(await page.screenshot()),
  });
  await page.getByText(/待上傳 1 張/).waitFor();
  await button("下一步 · 填寫物件資料").click();
  const progress = page.getByRole("progressbar", { name: "必填欄位進度" });
  await progress.waitFor();
  await button("前往待填欄位 · 標題").click();
  assert.ok(await title.evaluate((e) => document.activeElement === e));
  const before = await progress.evaluate((e) => e.value);
  await title.fill("isolated");
  assert.equal(await progress.evaluate((e) => e.value), before + 1);
  await button("1 · 照片").click();
  await page.getByText(/待上傳 1 張/).waitFor();
  assert.ok(await title.isHidden());
  await button("2 · 資料").click();
  assert.equal(await title.inputValue(), "isolated");
  await button("預覽物件").click();
  assert.ok(await title.isVisible());
  assert.equal(await button("儲存物件").count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS queued file, retained title and invalid preview guard " + engine.name());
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
    await fetch("http://127.0.0.1:54321/__test/reset", { method: "POST" });
    await page.goto(base + "/buy");
    await page.getByText("合成經紀業 · 加盟經營", { exact: true }).first().waitFor();
    await page.goto(base + "/property/12345678-1234-4234-8234-000000000002");
    await page
      .getByText(/經紀業及人員證照資料待補正/)
      .first()
      .waitFor();
    await page.getByRole("button", { name: "產生分享文案" }).click();
    await page.getByText(/公開狀態或廣告署名尚未確認/).waitFor();
    assert.equal(await page.getByLabel("分享文案", { exact: true }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log("PASS: 390px ad credit and unverified share gate", engine.name());
    await checkLogin(browser, engine, base);
    console.log("PASS: PWA manifest, icons, theme, installation " + engine.name());
  } finally {
    await browser.close();
  }
}
