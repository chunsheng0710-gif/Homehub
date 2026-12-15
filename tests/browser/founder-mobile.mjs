import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";
const target = "80000000-0000-4000-8000-000000000003";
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
  async function login(member) {
    const session = await (await fetch(api + "/__test/session?member=" + member)).json();
    await page.goto(base + "/buy");
    await page.evaluate(
      (s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)),
      session,
    );
    await page.goto(base + "/account");
    await page.getByRole("heading", { name: "會員中心", exact: true }).waitFor();
  }
  const heading = page.getByRole("heading", { name: "HOMEHUB HQ 創辦人管理中心" });
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await login("founder");
  await heading.waitFor({ timeout: 45000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const billing = page.getByRole("heading", { name: "刊登方案與價格管理" });
  const submit = page.getByRole("button", { name: "確認權限異動" });
  async function change(grant) {
    const reason = grant ? "CI founder grant" : "CI founder revoke";
    await page.getByLabel("目標會員 UUID").fill(target);
    await page.getByLabel("操作", { exact: true }).selectOption(grant ? "grant" : "revoke");
    await page.getByLabel("操作原因").fill(reason);
    assert.ok(await submit.isDisabled());
    await page.getByRole("checkbox", { name: /確認目標會員/ }).check();
    await submit.click();
    await page.getByText("原因：" + reason, { exact: true }).waitFor({ timeout: 45000 });
  }
  await change(true);
  await change(false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: founder HQ 390px grant, revoke and audit");
  await button("開啟刊登方案管理").click();
  await billing.waitFor();
  await page.getByLabel("方案代碼").fill("ci_plan");
  await page.getByLabel("方案名稱").fill("CI billing draft");
  await page.getByLabel("收費異動原因").fill("CI create draft");
  assert.ok(await button("新增草稿").isDisabled());
  const confirmation = page.getByRole("checkbox", { name: /確認方案及異動內容/ });
  await confirmation.check();
  await button("新增草稿").click();
  await page.getByText("原因：CI create draft", { exact: true }).waitFor();
  await page.getByLabel("選擇方案").selectOption({ label: "CI billing draft" });
  async function priceVersion(amount, quota, days, date, reason) {
    await page.getByLabel("價格（新台幣）").fill(amount);
    await page.getByLabel("刊登額度").fill(quota);
    await page.getByLabel("有效天數").fill(days);
    await page.getByLabel("生效時間（裝置本地時間）").fill(date);
    await page.getByLabel("收費異動原因").fill(reason);
    await confirmation.check();
    await button("新增價格版本").click();
    await page.getByText("原因：" + reason, { exact: true }).waitFor();
  }
  await priceVersion("299", "15", "30", "2099-01-01T12:00", "CI price one");
  await priceVersion("399", "20", "60", "2099-02-01T12:00", "CI price two");
  await page.getByText("V1 · NT$ 299", { exact: true }).waitFor();
  await page.getByText("V2 · NT$ 399", { exact: true }).waitFor();
  await page.getByText("20 件 · 60 天", { exact: true }).waitFor();
  await page.getByLabel("收費異動原因").fill("CI archive");
  await confirmation.check();
  await button("封存方案").click();
  await page.getByText("ci_plan · 已封存", { exact: true }).waitFor();
  await page.getByText("原因：CI archive", { exact: true }).waitFor();
  assert.ok(await button("新增價格版本").isDisabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: 390px billing draft, price history, quota, term, archive and audit");
  await login("admin");
  await page.getByRole("heading", { name: "個人找房中心" }).waitFor({ timeout: 45000 });
  assert.equal(await heading.count(), 0);
  assert.equal(await billing.count(), 0);
  assert.equal(await page.getByText("CI billing draft").count(), 0);
  assert.equal(await page.getByText("原因：CI founder grant").count(), 0);
  console.log("PASS: ordinary admin cannot see founder HQ or audit after account switch");
} finally {
  await browser.close();
}
