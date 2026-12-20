import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";
const listing = "12345678-1234-4234-8234-000000000001";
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
  const visible = (locator) => locator.waitFor({ state: "visible", timeout: 45000 });
  const section = (heading) =>
    page.getByRole("heading", { name: heading, exact: true }).locator("..");
  const button = (container, name) => container.getByRole("button", { name, exact: true });
  async function login(member, aal = "") {
    const session = await (await fetch(api + "/__test/session?member=" + member + aal)).json();
    await page.goto(base + "/buy");
    await page.evaluate(
      (value) => localStorage.setItem("sb-127-auth-token", JSON.stringify(value)),
      session,
    );
    await page.reload();
    await page.goto(base + "/account");
    await visible(page.getByRole("heading", { name: "會員中心", exact: true }));
  }
  async function openMember() {
    const member = section("客服與申訴");
    await button(member, "開啟案件").click();
    return member;
  }
  async function submit(member, category, message) {
    await member.getByLabel("案件類型").selectOption(category);
    if (category === "report") await member.getByLabel("公開物件 UUID（選填）").fill(listing);
    await member.getByLabel("案件內容").fill(message);
    await button(member, "送出客服案件").click();
    await visible(member.getByText(message, { exact: true }));
  }
  assert.equal((await fetch(api + "/__test/reset", { method: "POST" })).status, 200);
  assert.equal((await fetch(api + "/__test/member-reset", { method: "POST" })).status, 200);
  await login("a");
  const receipt = section("政策草案閱讀紀錄");
  assert.ok(await button(receipt, "記錄草案閱讀確認").isDisabled());
  await receipt.getByRole("checkbox").check();
  await button(receipt, "記錄草案閱讀確認").click();
  await visible(receipt.getByRole("status"));
  const firstReceipt = await receipt.getByRole("status").textContent();
  await button(receipt, "記錄草案閱讀確認").click();
  await visible(receipt.getByRole("status"));
  assert.equal(await receipt.getByRole("status").textContent(), firstReceipt);
  const member = await openMember();
  assert.ok(await button(member, "送出客服案件").isDisabled());
  await submit(member, "support", "CI private support request");
  await submit(member, "report", "CI private listing report");
  await submit(member, "appeal", "CI private member appeal");
  await member.getByLabel("案件類型").selectOption("privacy");
  await member.getByLabel("案件內容").fill("CI fourth request denied");
  await button(member, "送出客服案件").click();
  await visible(member.getByText("未完成送件，請確認帳號、內容及送件頻率。"));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: 390px policy receipt, support/report/appeal and rate-limit feedback");

  for (const [who, aal] of [
    ["b", ""],
    ["admin", ""],
    ["founder", "&aal=aal1"],
  ]) {
    await login(who, aal);
    const own = await openMember();
    await visible(own.getByText("目前沒有案件。"));
    assert.equal(await page.getByText("CI private listing report", { exact: true }).count(), 0);
    assert.equal(
      await page.getByRole("heading", { name: "創辦人案件管理", exact: true }).count(),
      0,
    );
  }
  console.log("PASS: 390px other member, ordinary admin and password-only founder isolation");

  await login("founder");
  const founder = section("創辦人案件管理");
  await visible(founder);
  await button(founder, "開啟案件").click();
  const report = founder.locator("article").filter({ hasText: "CI private listing report" });
  await visible(report);
  await button(report, "處理案件").click();
  await founder.getByLabel("處理結果").selectOption("in_review");
  await founder.getByLabel("給會員的回覆").fill("CI review reply");
  await button(founder, "確認更新案件").click();
  await visible(report.getByText("回覆：CI review reply", { exact: true }));
  await button(report, "處理案件").click();
  await founder.getByLabel("給會員的回覆").fill("CI resolution reply");
  await button(founder, "確認更新案件").click();
  await report.waitFor({ state: "hidden", timeout: 45000 });
  await login("a");
  const reopened = await openMember();
  await visible(reopened.getByText("回覆：CI resolution reply", { exact: true }));
  await visible(reopened.getByText("物件檢舉・已結案", { exact: true }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: 390px MFA founder review and resolution, member sees private reply");
} finally {
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await fetch(api + "/__test/reset", { method: "POST" });
  await browser.close();
}
