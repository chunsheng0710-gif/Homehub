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
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function login(member) {
    const session = await (await fetch(api + "/__test/session?member=" + member)).json();
    await page.goto(base + "/buy");
    await page.evaluate(
      (s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)),
      session,
    );
    await page.goto(base + "/account");
    await page.getByRole("heading", { name: "會員中心", exact: true }).waitFor();
    return session;
  }
  async function rpc(session, name, input) {
    return fetch(api + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
    });
  }
  await fetch(api + "/__test/member-reset", { method: "POST" });
  const founder = await login("founder");
  const expected = founder.user.id;
  const date = (days) => new Date(Date.now() + days * 86400000).toISOString();
  async function setup(name, fields) {
    const response = await rpc(founder, name, { _expected: expected, ...fields });
    assert.equal(response.status, 200);
    return response.json();
  }
  const plan = await setup("create_listing_plan", {
    _code: "subscription_ci",
    _name: "CI subscription",
    _reason: "synthetic",
  });
  const price1 = await setup("append_listing_plan_price", {
    _plan: plan,
    _price: 299,
    _quota: 15,
    _days: 30,
    _effective: date(1),
    _reason: "v1",
  });
  const price2 = await setup("append_listing_plan_price", {
    _plan: plan,
    _price: 399,
    _quota: 50,
    _days: 60,
    _effective: date(2),
    _reason: "v2",
  });
  await button("開啟房仲訂閱管理").click();
  await page.getByLabel("房仲會員 UUID").fill(agent);
  const starts = await page.evaluate(() => {
    const d = new Date(Date.now() + 4 * 86400000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  await page.getByLabel("預定開始時間（裝置本地時間）").fill(starts);
  const versions = page.getByLabel("適用價格版本");
  assert.equal(await versions.locator('option[value="' + price1 + '"]').count(), 0);
  await versions.selectOption(price2);
  await page.getByText(/預計到期：/).waitFor();
  await page.getByLabel("訂閱異動原因").fill("CI subscription create");
  const submit = button("確認訂閱草稿異動");
  assert.ok(await submit.isDisabled());
  await page.getByRole("checkbox", { name: /確認房仲/ }).check();
  await submit.click();
  await page.getByText("原因：CI subscription create", { exact: true }).waitFor();
  await page.getByText("價格版本 V2 · NT$ 399", { exact: true }).waitFor();
  await page.getByText("剩餘 3件", { exact: true }).waitFor();
  await page.getByText("假設剩餘 38件", { exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const rows = await fetch(api + "/rest/v1/agent_subscriptions", {
    headers: { Authorization: "Bearer " + founder.access_token },
  }).then((r) => r.json());
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.price_id, price2);
  assert.equal(Date.parse(row.ends_at) - Date.parse(row.starts_at), 60 * 86400000);
  await setup("append_listing_plan_price", {
    _plan: plan,
    _price: 599,
    _quota: 100,
    _days: 90,
    _effective: date(3),
    _reason: "v3",
  });
  const owner = await login("agent");
  await page.getByRole("heading", { name: "我的訂閱草稿" }).waitFor();
  await page.getByText("價格版本 V2 · NT$ 399", { exact: true }).waitFor();
  await page.getByText("剩餘 3件", { exact: true }).waitFor();
  await page.getByText("假設剩餘 38件", { exact: true }).waitFor();
  assert.equal(await submit.count(), 0);
  assert.equal(await page.getByText("原因：CI subscription create").count(), 0);
  assert.equal(
    (
      await rpc(owner, "cancel_agent_subscription_draft", {
        _expected: owner.user.id,
        _subscription: row.id,
        _reason: "forbidden",
      })
    ).status,
    403,
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log(
    "PASS: 390px subscription create, historical price, exact term and own read-only quota",
  );
  const other = await login("otherAgent");
  await page.getByRole("heading", { name: "我的訂閱草稿" }).waitFor();
  await page.getByText("尚無訂閱草稿", { exact: true }).waitFor();
  assert.equal(await page.getByText("價格版本 V2 · NT$ 399").count(), 0);
  assert.equal(
    (
      await rpc(other, "preview_agent_subscription_quota", {
        _expected: other.user.id,
        _subscription: row.id,
      })
    ).status,
    403,
  );
  const admin = await login("admin");
  await page.getByRole("heading", { name: "個人找房中心" }).waitFor();
  assert.equal(await button("開啟房仲訂閱管理").count(), 0);
  assert.equal(
    (
      await rpc(admin, "preview_agent_subscription_quota", {
        _expected: admin.user.id,
        _subscription: row.id,
      })
    ).status,
    403,
  );
  console.log("PASS: subscription cross-agent and ordinary-admin isolation");
  await login("founder");
  await button("開啟房仲訂閱管理").click();
  await page.getByLabel("訂閱操作").selectOption("cancel");
  await page.getByLabel("選擇待取消草稿").selectOption(row.id);
  await page.getByLabel("訂閱異動原因").fill("CI subscription cancel");
  await page.getByRole("checkbox", { name: /確認房仲/ }).check();
  await submit.click();
  await page.getByText("已取消草稿", { exact: true }).waitFor();
  await page.getByText("原因：CI subscription cancel", { exact: true }).waitFor();
  assert.ok(await submit.isDisabled());
  await login("agent");
  await page.getByText("已取消草稿", { exact: true }).waitFor();
  await page.getByText("剩餘 3件", { exact: true }).waitFor();
  await page.getByText("假設剩餘 38件", { exact: true }).waitFor();
  console.log("PASS: subscription cancellation audit and unchanged founding quota");
} finally {
  await browser.close();
}
