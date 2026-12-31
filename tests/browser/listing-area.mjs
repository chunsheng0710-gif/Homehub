import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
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
    const button = (name) => page.getByRole("button", { name, exact: true });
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
      return session;
    }
    page.setDefaultTimeout(25000);
    try {
      const engineName = engine.name();
      const overflow = async () =>
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          "width",
        );
      await fetch(api + "/__test/reset", { method: "POST" });
      await fetch(api + "/__test/member-reset", { method: "POST" });
      await fetch(api + "/__test/listing-fixture", { method: "POST" });
      const sampleId = "12345678-1234-4234-8234-000000000001";
      await page.goto(base + "/property/" + sampleId);
      await page.getByRole("link", { name: "登入後詢問房仲" }).click();
      await page.waitForURL(base + "/login#property-" + sampleId);
      const member = await (await fetch(api + "/__test/session?member=a")).json();
      await page.route(api + "/auth/v1/token**", (route) => route.fulfill({ json: member }), {
        times: 1,
      });
      await page.locator("input[type=email]").fill("isolated@example.test");
      await page.locator("input[type=password]").fill("isolated-fixture-only");
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL(base + "/property/" + sampleId);
      console.log("PASS same property after login", engineName);
      await login("agent");
      await page.getByRole("link", { name: "刊登物件", exact: true }).click();
      await button("下一步 · 填寫物件資料").click();
      await page.getByLabel("物件標題").fill("隔離測試宅");
      await page.getByLabel("公開路段（勿填門牌）").fill("合成路");
      await page.locator("select[name=district]").selectOption("西屯區");
      await page.getByLabel("完整地址（非公開）").fill("合成路555號");
      await page.getByLabel("總價（萬元）").fill("1100");
      await page.locator("input[name=area_ping]").fill("25");
      await button("展開區域地圖").click();
      await button("放大地圖").click();
      await button("全螢幕").click();
      await button("關閉").click();
      await page.getByText("設備、管理費與採光（選填）").click();
      await page.getByText(/建物與屋況揭露/).click();
      await page.getByLabel("漏水紀錄", { exact: true }).selectOption("有紀錄");
      await page.getByLabel("壁癌現況", { exact: true }).selectOption("待確認");
      await page.getByText("留意 · 曾有漏水紀錄", { exact: true }).waitFor();
      await page.getByLabel("陽台", { exact: true }).check();
      await page.getByLabel("管理費（元/月）").fill("2000");
      await page.getByText("建築履歷與資料來源（選填）").click();
      await page.getByLabel("建商", { exact: true }).fill("合成建設");
      await page.getByLabel("完工年份（西元）").fill("2020");
      await page.getByLabel("資料來源", { exact: true }).selectOption("屋主提供");
      await page.getByLabel("資料日期", { exact: true }).fill("2025-10-01");
      await button("＋ 新增附近機能").click();
      await page.getByLabel("機能類別").selectOption("火車站");
      await page.getByLabel("地標名稱").fill("合成車站");
      await page.getByLabel("步行（公尺）").fill("650");
      await page.getByLabel("開車（公尺）").fill("950");
      await page.getByText("火車站 · 約 650 公尺").waitFor();
      await button("開車").click();
      await page.getByText("火車站 · 約 950 公尺").waitFor();
      const links = await page
        .locator('a[href^="https://www.google.com/maps"]')
        .evaluateAll((as) => as.map((a) => decodeURIComponent(a.href)));
      assert(links.every((l) => !l.includes("555號")));
      assert(links.some((l) => l.includes("travelmode=driving")));
      await overflow();
      await button("預覽物件").click();
      await button("儲存物件").click();
      await button("編輯物件").click();
      await button("2 · 資料").click();
      await page.getByLabel("地標名稱").waitFor();
      assert.equal(await page.getByLabel("地標名稱").inputValue(), "合成車站");
      assert.equal(await page.getByLabel("開車（公尺）").inputValue(), "950");
      await page.getByText(/建物與屋況揭露/).click();
      assert.equal(await page.getByLabel("漏水紀錄", { exact: true }).inputValue(), "有紀錄");
      assert.equal(await page.getByLabel("壁癌現況", { exact: true }).inputValue(), "待確認");
      await page.getByText("建築履歷與資料來源（選填）").click();
      assert.equal(await page.getByLabel("建商", { exact: true }).inputValue(), "合成建設");
      assert.equal(await page.getByLabel("資料日期", { exact: true }).inputValue(), "2025-10-01");
      assert.equal(await page.getByLabel("資料來源", { exact: true }).inputValue(), "屋主提供");
      await page.getByLabel(/收起鍵盤後自動儲存本頁私人草稿/).check();
      await page.getByLabel("建商", { exact: true }).fill("修正建設");
      await page.getByLabel("建商", { exact: true }).blur();
      await page.getByText("私人草稿已儲存", { exact: true }).waitFor();
      console.log("PASS persisted extras + private address excluded + route toggle", engineName);
      const id = "12345678-1234-4234-8234-000000000001";
      await page.goto(base + "/property/" + id);
      await button("展開區域地圖").click();
      await button("放大地圖").waitFor();
      await page.getByText("請房仲說明並提供不動產說明書").waitFor();
      assert.equal(await page.locator("iframe").count(), 0);
      await page.getByLabel("附近機能分類").selectOption("高鐵站");
      assert(
        (await page.getByRole("link", { name: /搜尋附近高鐵站/ }).getAttribute("href")).startsWith(
          "https://www.google.com/maps/search/?",
        ),
      );
      await page.getByText("建築履歷與官方查詢").click();
      await page.getByText("查看各項揭露與計算方式").click();
      await page.getByText("已提供 3／28 項").waitFor();
      await page.getByText(/看房核對清單/).click();
      await page.getByLabel(/每月管理費多少/).check();
      await page.getByText(/剩 24 題/).waitFor();
      await page.getByLabel("成交年度").selectOption("2025");
      await page.getByLabel("成交建物類型").selectOption("1");
      await page.getByText(/每坪中位數 · .*筆 · 總價中位數/).waitFor();
      await page.getByText("加計管理費與購屋成本").click();
      await page.getByLabel("管理費（元／月）").fill("2000");
      await page.getByLabel(/稅費、保險與維護/).fill("12000");
      await page.getByLabel(/裝潢與一次性支出/).fill("300000");
      await page
        .getByText(/500,000 元/)
        .first()
        .waitFor();

      const ref = (await page.getByRole("button", { name: /複製物件編號/ }).innerText()).match(
        /AV-[A-Z0-9-]+/,
      )[0];
      for (const width of [320, 375, 430, 768, 1440, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await overflow();
        if (process.env.AREA_SHOTS === "1")
          await page.screenshot({
            path: "/tmp/area-" + engineName + width + ".png",
            fullPage: true,
          });
      }
      const price = page.getByLabel("房屋總價（萬元）", { exact: true });
      await price.fill("987");
      await page.getByText(/自訂目的地/).click();
      const destination = page.getByLabel("公開地標名稱");
      await destination.fill("合成路555號");
      assert.equal(await page.getByRole("link", { name: "步行路線" }).count(), 0);
      await destination.fill("測試火車站");
      await page.getByRole("link", { name: "步行路線" }).waitFor();
      await destination.evaluate((el) => el.setSelectionRange(2, 2));

      await page.evaluate(() => {
        window.original = document.querySelector("main h1");
      });
      await page.waitForTimeout(31500);
      assert.equal(await price.inputValue(), "987");
      assert.equal(await destination.inputValue(), "測試火車站");
      assert(
        await destination.evaluate(
          (el) => el === document.activeElement && el.selectionStart === 2,
        ),
      );

      assert(await page.evaluate(() => document.querySelector("main h1") === window.original));
      await button("收合區域地圖").waitFor();
      await fetch(api + "/__test/hide?id=" + id, { method: "POST" });
      await page.getByRole("heading", { name: "找不到公開物件" }).waitFor({ timeout: 42000 });
      assert.equal(await destination.count(), 0);
      await fetch(api + "/__test/reset", { method: "POST" });
      await page.goto(base + "/buy?q=" + ref);
      await page.getByText("CI 合成出售物件 01", { exact: true }).waitFor();
      assert.equal(await page.locator("article").count(), 1);
      console.log(
        "PASS public layout 320/390/768/1440, retained map & mortgage, ID lookup",
        engineName,
      );
    } catch (e) {
      console.log((await page.locator("body").innerText()).slice(0, 620));
      throw e;
    }
  } finally {
    await browser.close();
  }
}
