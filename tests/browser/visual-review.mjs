import { chromium } from "playwright-core";
import fs from "node:fs";
const output = process.argv[2] || "visual-output";
fs.mkdirSync(output, { recursive: true });
// Run against the local isolated fixture server with playwright-core and Chromium.
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
});
try {
  for (const width of [390, 375, 430, 768, 1440]) {
    const p = await b.newPage({
      viewport: {
        width,
        height: width === 768 ? 1024 : width === 1440 ? 950 : 844,
      },
      colorScheme: "light",
    });
    p.on("pageerror", (e) => console.log(e.message.slice(0, 120)));
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === "127.0.0.1" && u.port === "54321")
        return route.fulfill({
          status: 200,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-expose-headers": "content-range",
            "content-range": "*/0",
          },
          json: [],
        });
      return u.origin === "http://127.0.0.1:5173" ? route.continue() : route.abort();
    });
    await p.addInitScript(() => {
      window.metrics = { cls: 0 };
      for (const type of ["largest-contentful-paint", "layout-shift", "event"])
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) {
            if (type === "layout-shift" && !e.hadRecentInput) window.metrics.cls += e.value;
            if (type === "largest-contentful-paint") window.metrics.lcp = e.startTime;
            if (type === "event" && e.interactionId)
              window.metrics.eventMax = Math.max(e.duration, window.metrics.eventMax || 0);
          }
        }).observe({ type, buffered: true, durationThreshold: 16 });
    });
    for (const route of ["", "buy", "rent", "agent", "login", "?view=market", "?view=loan"]) {
      const res = await p.goto("http://127.0.0.1:5173/" + route, {
        waitUntil: "networkidle",
      });
      if (!res.ok()) {
        console.log((await p.innerText("body")).slice(0, 220));
        throw Error("HTTP " + res.status());
      }
      await p.evaluate(() => document.fonts.ready);
      for (const mode of ["light", "dark"]) {
        await p.emulateMedia({ colorScheme: mode });
        await p.waitForTimeout(300);
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth))
          throw Error("Horizontal overflow " + route + width + mode);
        if (route.startsWith("?view=") && (await p.evaluate(() => window.metrics.cls > 0.1)))
          throw Error("Tool layout shifted " + route + " " + width);
        await p.screenshot({
          path:
            output +
            "/" +
            (route.replace("?view=", "") || "home") +
            "-" +
            width +
            "-" +
            mode +
            ".jpg",
          quality: 86,
          fullPage: true,
        });
        console.log(
          route.replace("?view=", "") || "home",
          width,
          mode,
          await p.evaluate(() => [
            document.documentElement.scrollWidth - innerWidth,
            window.metrics.lcp,
            window.metrics.cls,
            performance.getEntriesByType("navigation")[0].loadEventEnd,
            performance.memory.usedJSHeapSize,
            performance.getEntriesByType("resource").filter((e) => e.name.includes("/rest/"))
              .length,
          ]),
        );
      }
      await p.emulateMedia({ colorScheme: "light" });
    }
    if (process.env.CHECK_SEARCH === "1") {
      await p.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
      await p.getByRole("button", { name: "想住在哪裡？" }).click();
      const panel = p.getByRole("dialog");
      await panel.getByLabel("關鍵字").fill("左營");
      await panel.getByRole("button", { name: /高雄市\s*左營區/ }).click();
      await panel.getByRole("button", { name: "租屋", exact: true }).click();
      await panel.getByRole("button", { name: "15,000 元" }).click();
      await p.waitForTimeout(320);
      await p.screenshot({
        path: output + "/search-" + width + ".jpg",
        quality: 90,
      });
      console.log(
        "interaction sample (not field INP)",
        width,
        await p.evaluate(() => window.metrics.eventMax),
      );
      await panel.getByRole("button", { name: "搜尋出租物件" }).click();
      await p.waitForURL("**/rent?**");
      const u = new URL(p.url());
      if (u.searchParams.get("maxPrice") !== "15000" || u.searchParams.get("district") !== "左營區")
        throw Error("Search filters lost");
    }
    if (process.env.CHECK_TOOLS === "1") {
      await p.goto("http://127.0.0.1:5173/?view=market", { waitUntil: "networkidle" });
      const click = (name) => p.getByRole("button", { name, exact: true }).click();
      if (await p.locator("iframe").count()) throw Error("Embed");
      await click("全螢幕");
      await click("放大地圖");
      await p.getByRole("button", { name: /全市 · 2×/ }).waitFor();
      await p.getByLabel("全螢幕選區").selectOption({ label: "北屯區" });
      await p.screenshot({ path: output + "/fullscreen-" + width + ".jpg" });
      await click("關閉");
      await p.getByText(/北屯區 · 295 筆/).waitFor();
      await click("行政區列表");
      await click("西屯區");
      await p.getByLabel("成交年度").selectOption("2020");
      await p.getByText(/西屯區 · 1,610 筆/).waitFor();
      for (const layer of ["出售開價", "月租開價"]) {
        await click(layer);
        await p.getByText("目前沒有可顯示的有效開價。").waitFor();
      }
      if (!p.url().endsWith("/?view=market")) throw Error("external navigation");
      await p.goto("http://127.0.0.1:5173/?view=loan", { waitUntil: "networkidle" });
      for (const colorScheme of ["light", "dark"]) {
        await p.emulateMedia({ colorScheme });
        await p.waitForTimeout(250);
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth))
          throw Error("overflow");
        await p.screenshot({
          path: output + "/loan-" + width + "-" + colorScheme + ".jpg",
          fullPage: true,
          quality: 88,
        });
      }
      await p.getByLabel("寬限期（月）").fill("12");
      const month = p.getByRole("slider", { name: "查看還款月份" });
      await month.press("End");
      await p.getByText(/剩餘本金 0 元/).waitFor();
      await month.press("Home");
      await p.getByText(/剩餘本金 8,000,000 元/).waitFor();
      await p.getByLabel("貸款年期（年）").fill("1");
      await p.getByRole("alert").waitFor();
      if (await month.count()) throw Error("stale results");
    }
    await p.close();
  }
} finally {
  await b.close();
}
