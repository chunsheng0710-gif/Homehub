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

      let packet;
      const source = {
        version: null,
        agentKind: "營業員",
        company: "合成經紀業",
        branch: "測試分店",
        number: "營字第123號",
        permit: "合成地字第1234506789號",
        baseHash: "fixture",
        title: "隔離測試宅",
      };
      const stub = async (route) => {
        const req = route.request().postDataJSON();
        const op = req?._op;
        let json = true;
        if (route.request().url().includes("av_ad_inbox"))
          json = [{ lid: sampleId, title: source.title }];
        else if (op === "read") json = source;
        else if (op === "submit") packet = req._data;
        else if (op === "inspect")
          json = { ...source, current: true, version: "v1", fields: packet.fields };
        else if (op === "approve") packet = req._data;
        return route.fulfill({ json });
      };
      await page.route(api + "/rest/v1/rpc/av_ad_*", stub);
      await button("廣告署名與送審").first().click();
      const form = page.locator("form").filter({ has: button("送交逐件審核") });
      await form.locator("[name=edition]").selectOption("base");
      await form.locator("[name=mode]").selectOption("加盟經營");
      assert.equal(await form.locator("[name=agency]").inputValue(), "");
      await form.getByRole("checkbox").first().check();
      for (const [name, value] of Object.entries({
        broker: "測試經紀人",
        cert: "簽字第567號",
        staff: "測試人員",
        brokerEnd: "2030-01-01",
        staffEnd: "2030-01-01",
        signature: "S-123",
        mandate: "M-123",
        mandateEnd: "2030-01-01",
        signEnd: "2030-01-01",
      }))
        await form.locator("[name=" + name + "]").fill(value);
      await form.getByRole("checkbox").last().check();
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        await overflow();
      }
      await button("送交逐件審核").click();
      await page.getByText(/已送交創辦人查核/).waitFor();
      assert.equal(packet.fields.permit, source.permit);
      assert.equal(packet.fields.number, source.number);
      assert.equal(packet.fields.role, "sales");
      await login("founder");
      await page.getByText("廣告署名查核與補正", { exact: true }).click();
      await button("查看待審廣告").click();
      await page.getByRole("button", { name: /AV-.*隔離測試宅/ }).click();
      await button("讀取本件待審資料").click();
      await page.getByLabel("逐件處置").selectOption("approve");
      const checks = page
        .locator("form")
        .filter({ has: button("確認處置") })
        .getByRole("checkbox");
      assert.equal(await checks.count(), 8);
      for (const check of await checks.all()) await check.check();
      await page.getByLabel("內部查核紀錄代碼").fill("VERIFY-1");
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        await overflow();
      }
      page.once("dialog", (dialog) => dialog.accept());
      await button("確認處置").click();
      await page.getByText(/核准完成/).waitFor();
      assert.equal(packet.checks.staffJob, true);
      console.log("PASS agent and founder ad form", engineName);
    } catch (e) {
      console.log((await page.locator("body").innerText()).slice(-460));
      throw e;
    }
  } finally {
    await browser.close();
  }
}
