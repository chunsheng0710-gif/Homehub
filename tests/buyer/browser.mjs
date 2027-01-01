import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:5182",
  api = "http://127.0.0.1:54322";
const selected =
  process.env.BUYER_BROWSER === "chromium"
    ? [["chromium", chromium]]
    : [
        ["chromium", chromium],
        ["webkit", webkit],
      ];
for (const [name, engine] of selected) {
  for (const width of [320, 390, 768, 1440]) {
    const browser = await engine.launch(
      name === "chromium" && process.env.CHROMIUM_PATH
        ? {
            executablePath: process.env.CHROMIUM_PATH,
            args: ["--single-process", "--no-zygote", "--disable-dev-shm-usage", "--disable-gpu"],
          }
        : {},
    );
    try {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: "block",
      });
      await ctx.route("**/*", (route) =>
        [base, api].includes(new URL(route.request().url()).origin)
          ? route.continue()
          : route.abort(),
      );
      const page = await ctx.newPage();
      page.setDefaultTimeout(35000);
      page.on("dialog", (dialog) => dialog.accept());
      const button = (name) => page.getByRole("button", { name, exact: true });
      const ready = (l) => l.waitFor({ state: "visible" });
      async function login(member) {
        const session = await (await fetch(api + "/__test/session?member=" + member)).json();
        // Use a static same-origin document, so a previous client-side auth redirect
        // cannot race the test's session setup (notably WebKit).
        await page.goto(base + "/robots.txt", { waitUntil: "load" });
        await page.evaluate(
          (s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)),
          session,
        );
        await page.goto(base + "/buyer");
      }
      // Logged-out route must never show the private center.
      await page.goto(base + "/buyer");
      await page.waitForURL(/\/login/, { waitUntil: "load" });
      await ready(page.getByRole("heading", { name: "歡迎回來" }));
      await page.waitForLoadState("networkidle");
      await login("a");
      await ready(page.getByRole("heading", { name: "我的購屋決策中心" }));
      const title = "CI buyer " + name + " " + width;
      await page.getByLabel("建立買房計畫").fill(title);
      await button("建立計畫").click();
      await ready(page.getByRole("heading", { name: "智慧找房" }));
      await page.getByLabel("用自己的話描述想找的房子").fill("台中市西屯區、三房、2000萬以內");
      await button("解析搜尋條件").click();
      await button("搜尋真實公開房源").click();
      await ready(page.getByText(/符合 20 件/));
      const adds = page.getByRole("button", { name: "加入買房計畫", exact: true });
      await adds.nth(0).click();
      await adds.nth(2).click();
      await button("購屋清單").click();
      await ready(page.getByRole("heading", { name: /我的物件/ }));
      const notes = page.getByLabel("私人看房筆記");
      await page
        .getByText(/私人看房問答/)
        .first()
        .click();
      await button("漏水與修繕").first().click();
      await page.getByLabel("答覆 1").first().fill("CI private answer");
      await notes.first().fill("CI private note " + title);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await button("儲存私人計畫").click();
      await ready(page.getByText("已儲存", { exact: true }));
      await page.reload();
      await ready(page.getByRole("heading", { name: "智慧找房" }));
      await button("購屋清單").click();
      assert.equal(await notes.first().inputValue(), "CI private note " + title);
      await button("決策比較").click();
      const checkboxes = page.locator("main input[type=checkbox]");
      await checkboxes.nth(0).check();
      await checkboxes.nth(1).check();
      await page.getByText(/看房答案差異/).click();
      await ready(page.getByText(/CI private answer/));
      await ready(button("產生公開比較摘要"));
      await button("產生公開比較摘要").click();
      const summary = await page.getByLabel("公開比較摘要").inputValue();
      assert.ok(summary.includes("公開物件比較"));
      assert.ok(!summary.includes("CI private note"));
      assert.ok(!summary.includes("CI private answer"));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await button("財務方案").click();
      await button("新增預算方案").click();
      await ready(page.getByText("寬限期後首月估算"));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await button("看房動態").click();
      await page.getByRole("checkbox", { name: "開啟站內追蹤" }).check();
      await button("檢查最新動態").click();
      await ready(page.getByText(/已檢查站內動態/));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await button("購屋清單").click();
      await button("清空筆記").first().click();
      await button("儲存私人計畫").click();
      await ready(page.getByText("已儲存", { exact: true }));
      await page.reload();
      await ready(page.getByRole("heading", { name: "智慧找房" }));
      await button("購屋清單").click();
      assert.equal(await notes.first().inputValue(), "");
      await login("b");
      await ready(page.getByRole("heading", { name: "我的購屋決策中心" }));
      assert.equal(await page.getByText(title, { exact: true }).count(), 0);
      await login("a");
      await ready(page.getByRole("heading", { name: "我的購屋決策中心" }));
      await page.getByLabel("目前計畫").selectOption({ label: title });
      await button("刪除計畫").click();
      await ready(page.getByText("已刪除計畫", { exact: true }));
      await ctx.close();
      console.log(
        "PASS " +
          name +
          " " +
          width +
          "px private plan, search, compare, persistence, deletion and owner switch",
      );
    } finally {
      await browser.close();
    }
  }
}
