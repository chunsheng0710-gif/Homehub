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
  await login("admin");
  await page.getByRole("heading", { name: "個人找房中心" }).waitFor({ timeout: 45000 });
  assert.equal(await heading.count(), 0);
  assert.equal(await page.getByText("原因：CI founder grant").count(), 0);
  console.log("PASS: ordinary admin cannot see founder HQ or audit after account switch");
} finally {
  await browser.close();
}
