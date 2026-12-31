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

      const ref = "AV-00000-00000-00000-00000-00001";
      const url = base + "/trust?ref=" + ref + "#cases";
      let cases = [];
      await page.route(api + "/rest/v1/rpc/av_trust_case*", async (r) => {
        const { _op, _body } = r.request().postDataJSON();
        if (_op === "create") {
          assert.equal(_body.lid, "00000000-0000-0000-0000-000000000001");
          cases = [
            {
              id: "case-fixture",
              lid: _body.lid,
              category: _body.category,
              rev: 1,
              stage: "open",
              history: [{ stamp: new Date().toISOString(), action: "create", note: _body.note }],
            },
          ];
        }
        return r.fulfill({
          json:
            _op === "mine"
              ? cases
              : _op === "summary"
                ? { enabled: true, waiting: 0 }
                : { id: "case-fixture" },
        });
      });
      await page.goto(url);
      await page.getByText("登入後送件與查詢紀錄").waitFor();
      assert.equal(await button("送出案件").count(), 0);
      await login("a");
      await page.goto(url);
      await page.getByLabel("服務類別").selectOption("copyright");
      await page.waitForFunction(() =>
        document.querySelector("#cases input")?.value.startsWith("AV-"),
      );
      await page.locator("#cases textarea").fill("隔離環境照片授權疑義");
      for (const w of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width: w, height: 850 });
        await overflow();
      }
      await button("送出案件").click();
      await page.getByText(/已記錄 · 案號/).waitFor();
      await button("讀取我的案件").click();
      await page.getByText("隔離環境照片授權疑義").waitFor();
      await page.route(api + "/auth/v1/logout*", (r) =>
        r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }),
      );
      await page.goto(base + "/account");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole("main").getByRole("button", { name: "登出", exact: true }).click();
      await page.waitForFunction(() => !localStorage.getItem("sb-127-auth-token"));
      await page.goBack();
      await page.goto(url);
      assert.ok(
        await page.evaluate(
          () =>
            ![localStorage, sessionStorage].some((s) =>
              JSON.stringify(s).includes("隔離環境照片授權疑義"),
            ),
        ),
      );
      await page.getByText("登入後送件與查詢紀錄").waitFor();
      assert.equal(await page.getByText("隔離環境照片授權疑義").count(), 0);
      console.log("PASS trust guest, member, report, logout", engineName);
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
