import assert from "node:assert/strict";

const { chromium, webkit } = await import(process.env.PRODUCT_PLAYWRIGHT || "playwright");
const base = process.env.PRODUCT_BASE || "http://127.0.0.1:5173";
const api = process.env.PRODUCT_API || "http://127.0.0.1:54321";
const id = "12345678-1234-4234-8234-000000000001";
for (const engine of [chromium, webkit]) {
  const executablePath = engine === chromium ? process.env.PRODUCT_CHROMIUM : undefined;
  const browser = await engine.launch(executablePath ? { executablePath } : {});
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: "block",
    });
    const frames = [];
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === base || url.origin === api) return route.continue();
      if (url.origin === "https://www.google.com" && url.pathname.startsWith("/maps/embed/v1/")) {
        frames.push(url);
        // All iframe requests are intercepted before they reach Google.
        return route.fulfill({ contentType: "text/html", body: "<p>Offline map fixture</p>" });
      }
      return route.abort();
    });
    await fetch(api + "/__test/reset", { method: "POST" });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(base + "/property/" + id);
    const consent = page.getByRole("button", { name: "同意並載入 Google 地圖" });
    await consent.waitFor();
    assert.equal(frames.length, 0);
    assert.equal(await page.locator('iframe[src*="google.com"]').count(), 0);
    await consent.click();
    await page.getByTitle("Google 地圖 · 概略位置").scrollIntoViewIfNeeded();
    await page
      .frameLocator('iframe[title="Google 地圖 · 概略位置"]')
      .getByText("Offline map fixture")
      .waitFor();
    await page.getByLabel("附近機能分類").selectOption("醫院");
    const full = page.getByRole("button", { name: "全螢幕 Google 地圖", exact: true });
    await full.click();
    const modal = page.getByRole("dialog", { name: "全螢幕 Google 地圖" });
    await modal.waitFor();
    await modal.getByRole("button", { name: "切換衛星地圖" }).click();
    const iframe = modal.getByTitle("Google 地圖 · 全螢幕概略位置");
    const url = new URL(await iframe.getAttribute("src"));
    assert.equal(url.searchParams.get("maptype"), "satellite");
    assert.match(url.searchParams.get("q"), /醫院/);
    assert.equal(await page.locator('iframe[src*="google.com"]').count(), 1);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const box = await iframe.boundingBox();
      assert.ok(box && box.width <= width && box.height >= 500);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await modal.getByRole("button", { name: "返回物件" }).click();
    await page.getByRole("button", { name: "關閉 Google 地圖" }).click();
    assert.equal(await page.locator('iframe[src*="google.com"]').count(), 0);
    assert.ok(frames.length > 0);
    assert.ok(frames.every((f) => !/[號室樓]/.test(f.searchParams.get("q") || "")));
    console.log(
      "PASS",
      engine.name(),
      "offline embed consent, satellite, categories, fullscreen 320/390/768/1440",
    );
  } finally {
    await browser.close();
  }
}
