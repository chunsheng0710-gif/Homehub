import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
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
      await page.goto(base + "/buy?district=X", { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: "暫時無法連線" }).waitFor();
      assert.deepEqual(await page.evaluate(() => caches.keys()), []);
      await context.route("**/*", (route) =>
        ["http://127.0.0.1:5174", "http://127.0.0.1:54321"].includes(
          new URL(route.request().url()).origin,
        )
          ? route.continue()
          : route.abort(),
      );
      await context.setOffline(false);
      await page.goto(base + "/rent", { waitUntil: "domcontentloaded" });
      await page.getByRole("navigation", { name: "底部選單" }).waitFor();
    }
    console.log("PASS: PWA manifest, icons, theme, installation " + engine.name());
  } finally {
    await browser.close();
  }
}
