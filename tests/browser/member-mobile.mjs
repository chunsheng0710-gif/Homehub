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
  await visible(page.getByText("已記錄瀏覽", { exact: true }));
  await page.goto(base + "/buy?city=台中市");
  await page.getByLabel("搜尋名稱").fill("CI A private search");
  await button("儲存搜尋").click();
  await visible(page.getByText("搜尋條件已儲存", { exact: true }));
  await page.goto(base + "/account");
  await visible(page.getByText("CI A private search", { exact: true }));
  const feed = page.getByRole("region", { name: "找房動態" });
  await visible(feed.getByText(/比對最新 [1-9]/));
  await button("低價優先").click();
  await visible(feed.getByRole("link", { name: /合成出售物件/ }).first());
  assert.equal(await button("低價優先").getAttribute("aria-pressed"), "true");
  await button("新上架").click();
  await visible(feed.getByText(/目前沒有新的符合物件|· 新上架/).first());
  await button("未收藏優先").click();
  assert.match(
    await feed.getByRole("link", { name: "查看全部與調整條件" }).getAttribute("href"),
    /city=/,
  );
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
  assert.equal(await feed.getByRole("combobox").count(), 0);
  assert.equal(await page.getByText("CI A private search").count(), 0);
  console.log("PASS: hidden references, history clearing and account switch");
  await control("/__test/reset");
  await login("a");
  await page.goto(base + "/property/" + id);
  const form = page.getByRole("region", { name: "物件詢問" });
  const messageInput = form.getByRole("textbox", { name: "詢問內容", exact: true });
  const send = form.getByRole("button", { name: "送出詢問" });
  await form.getByRole("button", { name: "預約看房", exact: true }).click();
  const dateInput = form.getByLabel("希望看房日期（台灣時間）");
  const slotInput = form.getByLabel("希望看房時段");
  await form.getByRole("checkbox").check();
  assert.ok(await send.isDisabled());
  const tomorrow = new Date(Date.now() + 32 * 3600000).toISOString().slice(0, 10);
  await dateInput.fill(tomorrow);
  await visible(form.getByRole("list", { name: "看房申請進度" }));
  assert.ok(await dateInput.getAttribute("max"));
  await slotInput.selectOption({ label: "下午 13:00–17:00" });
  assert.ok(await send.isEnabled());
  assert.match(await messageInput.inputValue(), /尚未確認預約/);
  await dateInput.fill("2000-01-01");
  assert.ok(await send.isDisabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await form.getByRole("button", { name: "改為一般詢問" }).click();
  await form.getByRole("checkbox").uncheck();
  await messageInput.fill("CI private inquiry message");
  console.log("PASS: viewing request date, slot, consent and 390px layout");
  assert.ok(await send.isDisabled());
  await form.getByRole("checkbox").check();
  await send.click();
  await visible(form.getByText("詢問已送出，可至會員中心查詢。"));
  await page.goto(base + "/account");
  const consumer = page.getByRole("region", { name: "我的物件詢問" });
  await visible(consumer.getByText("CI private inquiry message"));
  await consumer.getByRole("button", { name: "快捷訊息", exact: true }).click();
  await consumer.getByRole("button", { name: /傳送「請問物件還在嗎/ }).click();
  await visible(consumer.getByText("請問物件還在嗎？", { exact: true }));
  await control("/__test/listing-fixture");
  await login("b");
  await page.goto(base + "/account");
  await visible(consumer.getByText("目前沒有詢問案件"));
  await login("otherAgent");
  await page.goto(base + "/account");
  const crm = page.getByRole("region", { name: "房仲 CRM 詢問案件" });
  await visible(crm.getByText("目前沒有詢問案件"));
  assert.equal(await page.getByText("請問物件還在嗎？", { exact: true }).count(), 0);
  await login("agent");
  await page.goto(base + "/account");
  await visible(crm.getByText("CI private inquiry message"));
  await crm.getByRole("link", { name: "對方已回覆 1 件" }).click();
  await visible(crm.getByText("請問物件還在嗎？", { exact: true }));
  await crm.getByRole("button", { name: /傳送「收到/ }).click();
  await visible(crm.getByText("收到，我會確認物件現況", { exact: true }));
  const jump = crm.getByRole("link", { name: "未讀詢問 1 件" });
  await jump.click();
  await page.waitForFunction(() =>
    document.querySelector("article:target")?.textContent.includes("CI private inquiry message"),
  );
  await crm.getByLabel("確認標為已讀").check();
  await crm.getByRole("button", { name: "標為已讀", exact: true }).click();
  await visible(crm.getByText("已讀", { exact: true }));
  assert.equal(await jump.count(), 0);
  await login("a");
  await page.goto(base + "/account");
  await visible(consumer.getByText("已讀", { exact: true }));
  await visible(
    page
      .getByRole("region", { name: "通知中心" })
      .getByRole("link", { name: /我的詢問.*1 件提醒/ }),
  );
  await consumer.getByRole("link", { name: "對方已回覆 1 件" }).click();
  await visible(consumer.getByText("收到，我會確認物件現況", { exact: true }));
  await consumer.getByLabel("確認撤回詢問").check();
  await consumer.getByRole("button", { name: "撤回詢問", exact: true }).click();
  await visible(consumer.getByText("已撤回", { exact: true }));
  await login("agent");
  await page.goto(base + "/account");
  await visible(crm.getByText("詢問內容已撤回"));
  assert.equal(await crm.getByText("快捷訊息", { exact: true }).count(), 0);
  console.log("PASS ephemeral two-way inquiry replies and withdrawal");
  assert.equal(await crm.getByText("CI private inquiry message").count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await control("/__test/reset");
  await login("a");
  await page.goto(base + "/property/" + id);
  await form.getByRole("button", { name: "預約看房", exact: true }).click();
  await dateInput.fill(tomorrow);
  await slotInput.selectOption({ label: "下午 13:00–17:00" });
  await form.getByRole("checkbox").check();
  await send.click();
  await visible(form.getByText("詢問已送出，可至會員中心查詢。"));
  await login("agent");
  await page.goto(base + "/account");
  const clickAction = async (region, name) => {
    await region.getByRole("button", { name, exact: true }).click();
    await region.getByRole("button", { name: "確定" + name, exact: true }).click();
  };
  await clickAction(crm, "確認看房");
  await visible(crm.getByText("已確認看房", { exact: true }));
  await crm.getByRole("button", { name: "提議改期", exact: true }).click();
  await crm.getByLabel("改期日期").fill(tomorrow);
  await crm.getByRole("button", { name: "確定提議改期" }).click();
  await visible(crm.getByText(/確認前保留原時段/));
  await login("b");
  await page.goto(base + "/account");
  await visible(consumer.getByText("目前沒有詢問案件"));
  assert.equal(await consumer.getByRole("region", { name: "看房行事曆" }).count(), 0);
  await login("a");
  await page.goto(base + "/account");
  await clickAction(consumer, "接受改期");
  const calendar = consumer.getByRole("region", { name: "看房行事曆" });
  await visible(calendar.getByText(/上午 09:00/));
  await calendar.getByText("按日期查看", { exact: true }).click();
  if (!(await calendar.getByLabel("回到本月").innerText()).includes(tomorrow.slice(0, 7)))
    await calendar.getByLabel("下個月").click();
  await calendar.getByRole("button", { name: tomorrow + "，1 筆" }).click();
  await visible(calendar.getByText(/清除日期篩選/));
  await calendar.getByLabel("只看已確認").check();
  await visible(calendar.getByText("已確認看房", { exact: true }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: isolated booking confirmation, retained slot, calendar and account switch");
  console.log("PASS: inquiry consent, assigned agent CRM, account isolation and withdrawal");
} finally {
  await fetch(api + "/__test/reset", { method: "POST" });
  await browser.close();
}
