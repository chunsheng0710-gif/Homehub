import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";
const id = "12345678-1234-4234-8234-000000000001";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === base || origin === api ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const control = async (path) =>
    assert.equal((await fetch(api + path, { method: "POST" })).status, 200);
  const visible = (locator) => locator.waitFor({ state: "visible", timeout: 45000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function login(member) {
    const session = await (await fetch(api + "/__test/session?member=" + member)).json();
    await page.goto(base + "/buy");
    await page.evaluate(
      (s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)),
      session,
    );
    await page.reload();
  }
  await control("/__test/reset");
  await control("/__test/member-reset");
  await login("a");
  await page.goto(base + "/property/" + id);
  await button("收藏物件").click({ timeout: 45000 });
  await button("取消收藏").click({ timeout: 45000 });
  await button("收藏物件").click({ timeout: 45000 });
  await button("記錄此次瀏覽").click({ timeout: 45000 });
  await page.goto(base + "/buy?city=台中市");
  await page.getByLabel("搜尋名稱").fill("CI A private search");
  await button("儲存搜尋").click();
  await visible(page.getByText("搜尋條件已儲存", { exact: true }));
  await page.goto(base + "/account");
  await visible(page.getByText("CI A private search", { exact: true }));
  await visible(page.getByRole("heading", { name: "我的收藏（1/200）" }));
  await visible(page.getByRole("heading", { name: "最近瀏覽（1/50）" }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: authenticated 390px favorites, removal, search and explicit history");
  await control("/__test/hide?id=" + id);
  await visible(page.getByText("物件已不公開", { exact: true }).first());
  await button("取消收藏").click({ timeout: 45000 });
  await button("清除全部瀏覽紀錄").click({ timeout: 45000 });
  await visible(page.getByRole("heading", { name: "最近瀏覽（0/50）" }));
  await login("b");
  await page.goto(base + "/account");
  await visible(page.getByRole("heading", { name: "我的收藏（0/200）" }));
  await visible(page.getByText("尚無儲存搜尋"));
  assert.equal(await page.getByText("CI A private search").count(), 0);
  console.log("PASS: hidden references, history clearing and account switch");
  await control("/__test/reset");
  await login("a");
  await page.goto(base + "/property/" + id);
  const form = page.getByRole("region", { name: "物件詢問" });
  const messageInput = form.getByRole("textbox", { name: "詢問內容", exact: true });
  await messageInput.fill("CI private inquiry message");
  const send = form.getByRole("button", { name: "送出詢問" });
  assert.ok(await send.isDisabled());
  await form.getByRole("checkbox").check();
  await send.click();
  await visible(form.getByText("詢問已送出，可至會員中心查詢。"));
  await page.goto(base + "/account");
  const consumer = page.getByRole("region", { name: "我的物件詢問" });
  await visible(consumer.getByText("CI private inquiry message"));
  await login("b");
  await page.goto(base + "/account");
  await visible(consumer.getByText("目前沒有詢問案件"));
  await login("otherAgent");
  await page.goto(base + "/account");
  const crm = page.getByRole("region", { name: "房仲 CRM 詢問案件" });
  await visible(crm.getByText("目前沒有詢問案件"));
  await login("agent");
  await page.goto(base + "/account");
  await visible(crm.getByText("CI private inquiry message"));
  await crm.getByLabel("確認標為已讀").check();
  await crm.getByRole("button", { name: "標為已讀", exact: true }).click();
  await visible(crm.getByText("已讀", { exact: true }));
  await login("a");
  await page.goto(base + "/account");
  await visible(consumer.getByText("已讀", { exact: true }));
  await consumer.getByLabel("確認撤回詢問").check();
  await consumer.getByRole("button", { name: "撤回詢問", exact: true }).click();
  await visible(consumer.getByText("已撤回", { exact: true }));
  await login("agent");
  await page.goto(base + "/account");
  await visible(crm.getByText("詢問內容已撤回"));
  assert.equal(await crm.getByText("CI private inquiry message").count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: inquiry consent, assigned agent CRM, account isolation and withdrawal");
  await login("a");
  await page.goto(base + "/property/" + id);
  await page.getByText("檢舉物件或房仲", { exact: true }).click();
  const reportForm = page.getByRole("region", { name: "檢舉表單" });
  await reportForm.getByLabel("檢舉詳細內容").fill("CI confidential report details");
  const submitReport = reportForm.getByRole("button", { name: "提交檢舉" });
  assert.ok(await submitReport.isDisabled());
  await reportForm.getByRole("checkbox").check();
  await submitReport.click();
  await visible(reportForm.getByText("檢舉已提交，請至會員中心追蹤。"));
  await page.goto(base + "/account");
  const ownReports = page.getByRole("region", { name: "我的檢舉紀錄" });
  await visible(ownReports.getByText("CI confidential report details"));
  await login("agent");
  await page.goto(base + "/account");
  await visible(ownReports.getByText("目前沒有檢舉案件"));
  const queue = page.getByRole("region", { name: "創辦人檢舉後台" });
  assert.equal(await queue.count(), 0);
  await login("admin");
  await page.goto(base + "/account");
  await visible(ownReports.getByText("目前沒有檢舉案件"));
  assert.equal(await queue.count(), 0);
  await login("founder");
  await page.goto(base + "/account");
  await visible(queue.getByText("CI confidential report details"));
  async function review(to, reason) {
    await queue.getByLabel("案件處理結果").selectOption(to);
    await queue.getByLabel("案件處理原因").fill(reason);
    const submit = queue.getByRole("button", { name: "提交案件處理" });
    assert.ok(await submit.isDisabled());
    await queue.getByRole("checkbox").check();
    await submit.click();
    await visible(queue.getByText("此狀態沒有案件"));
    await queue.getByLabel("檢舉案件狀態").selectOption(to);
    await visible(queue.getByText("處理原因：" + reason, { exact: true }));
  }
  await review("reviewing", "CI review reason");
  await review("resolved", "CI resolution reason");
  await login("a");
  await page.goto(base + "/account");
  await visible(ownReports.getByText("已處理", { exact: true }));
  assert.equal(await ownReports.getByText("CI review reason").count(), 0);
  await page.goto(base + "/property/" + id);
  await visible(page.getByRole("region", { name: "物件詢問" }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: private report tracking, founder review audit and no automatic sanction");
} finally {
  await fetch(api + "/__test/reset", { method: "POST" });
  await browser.close();
}
