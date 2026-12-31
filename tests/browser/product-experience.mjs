import assert from "node:assert/strict";

const { chromium, webkit } = await import(process.env.PRODUCT_PLAYWRIGHT || "playwright");
const base = process.env.PRODUCT_BASE || "http://127.0.0.1:5173";
const api = process.env.PRODUCT_API || "http://127.0.0.1:54321";
const sizes = [320, 390, 768, 1440];

for (const engine of [chromium, webkit]) {
  const executablePath = engine === chromium ? process.env.PRODUCT_CHROMIUM : undefined;
  const browser = await engine.launch(executablePath ? { executablePath } : {});
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      timezoneId: "Asia/Taipei",
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === base || origin === api ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    async function layouts(label) {
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.waitForFunction(
          (dark) => document.documentElement.classList.contains("dark") === dark,
          colorScheme === "dark",
        );
        for (const width of sizes) {
          await page.setViewportSize({ width, height: 844 });
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            engine.name() + " " + label + " " + colorScheme + " overflow at " + width,
          );
        }
        console.log("PASS", engine.name(), label, colorScheme, sizes.join("/"));
      }
      await page.emulateMedia({ colorScheme: "light" });
      await page.setViewportSize({ width: 390, height: 844 });
    }
    async function reset(path) {
      assert.equal((await fetch(api + path, { method: "POST" })).status, 200);
    }
    async function login(member) {
      const session = await (await fetch(api + "/__test/session?member=" + member)).json();
      await page.route(
        base + "/__fixture-login",
        (route) => route.fulfill({ contentType: "text/html", body: "<title>fixture</title>" }),
        { times: 1 },
      );
      await page.goto(base + "/__fixture-login");
      await page.evaluate(
        (s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)),
        session,
      );
      await page.goto(base + "/account");
      await page.getByRole("heading", { name: "會員中心", exact: true }).waitFor();
    }

    await reset("/__test/reset");
    await reset("/__test/member-reset");
    await reset("/__test/listing-fixture");

    await page.goto(base + "/");
    await page.getByRole("button", { name: "想住在哪裡？" }).waitFor();
    await layouts("home");

    const query = new URLSearchParams({ city: "台中市", district: "xitun", sort: "price_asc" });
    await page.goto(base + "/buy?" + query);
    await page.locator("article").nth(1).waitFor();
    await layouts("search");
    await page.locator("article").first().getByRole("button", { name: "加入比較" }).click();
    await page.locator("article").nth(1).getByRole("button", { name: "加入比較" }).click();
    await button("比較 2 件物件").click();
    const compare = page.getByRole("dialog", { name: "物件比較" });
    await compare.getByRole("table").waitFor();
    assert.equal(await compare.getByRole("rowheader", { name: "管理費", exact: true }).count(), 1);
    assert.equal(await compare.getByRole("link", { name: "查看詳情" }).count(), 2);
    await layouts("comparison");
    await compare.getByRole("link", { name: "查看詳情" }).first().click();
    await page.getByRole("region", { name: "位置與生活機能" }).waitFor();
    await page.getByLabel("看房決策摘要").waitFor();
    assert.equal(await page.locator('iframe[src*="google.com"]').count(), 0);
    await page.getByLabel("附近機能分類").selectOption("高鐵站");
    const external = await page.getByRole("link", { name: /搜尋附近高鐵站/ }).getAttribute("href");
    assert.equal(new URL(external).hostname, "www.google.com");
    await layouts("property and no-key map");
    await page.getByRole("link", { name: "返回搜尋" }).click();
    await page.locator("article").first().waitFor();
    for (const [key, value] of query)
      assert.equal(new URL(page.url()).searchParams.get(key), value);
    console.log("PASS", engine.name(), "explicit return preserves search");
    await page.goto(base + "/buy?sort=price_asc&city=台中市");
    const lowerCard = page
      .locator("article")
      .nth(5)
      .getByRole("link", { name: /CI 合成出售物件/ });
    await lowerCard.scrollIntoViewIfNeeded();
    const priorY = await page.evaluate(() => scrollY);
    assert.ok(priorY > 500);
    await lowerCard.click();
    await page.getByRole("link", { name: "返回搜尋" }).click();
    await page.waitForFunction((previous) => Math.abs(scrollY - previous) < 50, priorY);
    console.log("PASS", engine.name(), "search return restores prior scroll");

    await login("a");
    await page.goto(base + "/property/12345678-1234-4234-8234-000000000001");
    await button("收藏物件").click();
    await button("取消收藏").waitFor();
    await page.goto(base + "/account");
    await page.getByRole("heading", { name: "個人找房中心" }).waitFor();
    await page.getByRole("heading", { name: "我的收藏（1/200）" }).waitFor();
    await layouts("account and favorites");

    await login("agent");
    await page.getByRole("link", { name: "刊登物件", exact: true }).click();
    await button("下一步 · 填寫物件資料").click();
    await page.getByLabel("物件標題").fill("隔離體驗草稿");
    await page.getByLabel("公開路段（勿填門牌）").fill("合成路");
    await page.locator("select[name=district]").selectOption("西屯區");
    await page.getByLabel("完整地址（非公開）").fill("合成路555號");
    await page.getByLabel("總價（萬元）").fill("1100");
    await page.locator("input[name=area_ping]").fill("25");
    await layouts("agent draft form");
    await button("預覽物件").click();
    await button("儲存物件").click();
    await button("編輯物件").first().click();
    const title = page.getByLabel("物件標題");
    await title.fill("隔離體驗草稿更新");
    await title.evaluate((el) => el.setSelectionRange(3, 3));
    await page.waitForTimeout(31500);
    assert.equal(await title.inputValue(), "隔離體驗草稿更新");
    assert.ok(
      await title.evaluate((el) => el === document.activeElement && el.selectionStart === 3),
    );
    console.log("PASS", engine.name(), "typing survives background refresh");
    await button("儲存私人草稿 · 留在本頁").click();
    await page.getByText("私人草稿已儲存", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("物件標題").inputValue(), "隔離體驗草稿更新");
    await layouts("agent private save");
    await button("取消").click();
    await button("編輯物件").first().click();
    assert.equal(await page.getByLabel("物件標題").inputValue(), "隔離體驗草稿更新");
    console.log("PASS", engine.name(), "direct draft save remains private and persists");
    await context.close();
  } finally {
    await browser.close();
  }
}
