import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";
const agent = "82000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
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
  const visible = (locator) => locator.waitFor({ state: "visible", timeout: 45000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const control = async (path) =>
    assert.equal((await fetch(api + path, { method: "POST" })).status, 200);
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
    await page.goto(base + "/agent");
  }
  async function workspace() {
    await button("開啟 Agent Pro").click({ timeout: 45000 });
    await visible(page.getByRole("heading", { name: "CRM 2.0 客戶管理" }));
  }
  async function noOverflow() {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  await control("/__test/reset");
  await control("/__test/member-reset");
  await control("/__test/listing-fixture");
  await login("agent");
  await workspace();
  await page.getByLabel("公開姓名").fill("CI Agent Pro");
  await page.getByLabel("公開介紹").fill("Synthetic biography");
  await page.getByLabel(/同意公開名片及經紀業名稱/).check();
  await page.getByLabel("同意顯示已公開授權物件").check();
  await button("儲存名片設定").click();
  const link = page.getByRole("link", { name: /查看名片連結/ });
  await visible(link);
  const cardUrl = new URL(await link.getAttribute("href"));
  const card = base + cardUrl.pathname + cardUrl.search;
  await noOverflow();
  await page.goto(card);
  await visible(page.getByText("名片未公開、資格已失效或網址有誤。"));
  await login("founder");
  await page.goto(base + "/account");
  await page.getByLabel("房仲會員 UID").fill(agent);
  await page.getByLabel("核驗有效期限（台灣時間）").fill("2027-12-31");
  await page.getByLabel(/核驗或撤銷原因/).fill("CI synthetic qualification");
  await page.getByLabel("我已核對真實資格及本次異動對象").check();
  await button("確認核驗效期").click();
  await visible(page.getByText("資格核驗已更新。"));
  await page.goto(card);
  await visible(page.getByRole("heading", { name: "CI Agent Pro" }));
  await noOverflow();
  assert.equal(await page.getByText("Synthetic biography", { exact: true }).count(), 1);
  await page.getByRole("link", { name: /查看物件 ·/ }).click();
  assert.equal(new URL(page.url()).hash, "#agent-homes");
  await page.getByRole("link", { name: "聯絡與分享" }).click();
  assert.equal(new URL(page.url()).hash, "#agent-share");
  await button("製作 QR 名片").click();
  await page.getByAltText("房仲分享名片與 QR Code").evaluate((img) => img.decode());
  await noOverflow();
  console.log("PASS: 390px card opt-in, MFA founder verification and public view");

  await login("agent");
  await workspace();
  const create = page.locator("form").filter({
    has: page.getByRole("heading", { name: "新增客戶", exact: true }),
  });
  await create.getByLabel("客戶稱呼").fill("CI private client");
  await create.getByLabel("需求").fill("CI private need");
  await create.getByLabel("回訪日期").fill("2026-01-01");
  await create.getByLabel("私人備註").fill("CI confidential note");
  await create.getByRole("button", { name: "新增客戶" }).click();
  assert.equal(await page.getByRole("heading", { name: "CI private client" }).count(), 0);
  await create.getByLabel(/已取得客戶同意/).check();
  await create.getByRole("button", { name: "新增客戶" }).click();
  const row = page.locator("form").filter({
    has: page.getByRole("heading", { name: "CI private client" }),
  });
  await visible(row);
  await visible(row.getByText("回訪日期已到，請確認客戶需求。"));
  const follow = page.getByRole("region", { name: "本頁回訪" });
  await follow.getByRole("button", { name: /未來七天/ }).click();
  await visible(follow.getByText("本頁沒有符合的回訪。"));
  await follow.getByRole("button", { name: /逾期/ }).click();
  await visible(row);
  const due = button("只看到期");
  await due.click();
  assert.equal(await due.getAttribute("aria-pressed"), "true");
  await visible(row);
  await due.click();
  const priority = page.getByRole("button", { name: "待回訪優先" });
  await priority.click();
  assert.equal(await priority.getAttribute("aria-pressed"), "true");
  await row.getByLabel("進度").selectOption("contacted");
  await row.getByRole("button", { name: "儲存修改" }).click();
  await visible(row.getByText("客戶資料已儲存。"));
  await noOverflow();
  await login("otherAgent");
  await workspace();
  await visible(page.getByText("目前沒有客戶資料。"));
  assert.equal(await page.getByRole("heading", { name: "CI private client" }).count(), 0);
  await page.goto(card);
  await visible(page.getByRole("heading", { name: "CI Agent Pro" }));
  assert.equal(await page.getByText("CI confidential note").count(), 0);
  await login("agent");
  await workspace();
  await visible(row);
  assert.equal(await row.getByLabel("進度").inputValue(), "contacted");
  await row.getByRole("button", { name: "刪除客戶" }).click();
  await row.getByRole("button", { name: "確認永久刪除" }).click();
  await visible(page.getByText("目前沒有客戶資料。"));
  await page.getByLabel(/同意公開名片及經紀業名稱/).uncheck();
  await button("儲存名片設定").click();
  await visible(page.getByText("已儲存。公開狀態仍取決於有效資格與同意。"));
  await page.goto(card);
  await visible(page.getByText("名片未公開、資格已失效或網址有誤。"));
  console.log(
    "PASS: 390px CRM consent, edit, follow-up, cross-account, delete and card revocation",
  );
} finally {
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await browser.close();
}
