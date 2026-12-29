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
  async function login(member, aal = "aal2") {
    const session = await (
      await fetch(api + "/__test/session?member=" + member + "&aal=" + aal)
    ).json();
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
  }
  const heading = page.getByRole("heading", { name: "ARELVONI HQ 創辦人管理中心" });
  assert.equal((await fetch(api + "/__test/reset", { method: "POST" })).status, 200);
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await login("founder");
  await heading.waitFor({ timeout: 45000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const metrics = page.getByRole("region", { name: "營運統計" });
  await metrics.waitFor({ timeout: 45000 });
  await metrics.getByRole("heading", { name: "正常會員占比" }).waitFor();
  await metrics.getByRole("region", { name: "看房轉換漏斗" }).waitFor();
  assert.equal(await metrics.locator("dt").first().textContent(), "待審核申請");
  const updated = metrics.locator("time");
  const firstUpdate = await updated.getAttribute("datetime");
  assert.ok(Number.isFinite(Date.parse(firstUpdate)));
  await metrics.getByText("會員總數", { exact: true }).waitFor();
  await metrics.getByText("正常會員", { exact: true }).waitFor();
  await metrics.getByText("房仲角色數", { exact: true }).waitFor();
  await metrics.getByText("管理員數", { exact: true }).waitFor();
  await metrics.getByText("待審核申請", { exact: true }).waitFor();
  await metrics.getByText("公開物件", { exact: true }).waitFor();
  await button("重新整理營運數據").click();
  await metrics.waitFor({ timeout: 45000 });
  await page.waitForFunction((previous) => {
    const value = document.querySelector('[aria-label="營運統計"] time')?.dateTime;
    return value && Date.parse(value) > Date.parse(previous);
  }, firstUpdate);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: founder operating metrics and manual refresh at 390px");
  const preview = page.getByRole("region", { name: "房仲預覽介面" });
  await button("開啟房仲預覽").click();
  await preview.waitFor();
  assert.ok(await preview.getByRole("button", { name: "上架（預覽停用）" }).isDisabled());
  await preview.getByRole("button", { name: "新增物件（預覽）" }).click();
  await preview.getByLabel("物件標題").fill("CI local preview");
  assert.ok(await preview.getByRole("button", { name: "儲存物件（預覽停用）" }).isDisabled());
  await preview.getByRole("button", { name: "取消" }).click();
  await preview.getByRole("button", { name: "管理照片（預覽）" }).click();
  assert.ok(await preview.getByLabel("照片上傳（預覽停用）").isDisabled());
  await preview.getByRole("button", { name: "開啟 Agent Pro 預覽" }).click();
  await preview.getByLabel("公開姓名").fill("CI local card");
  assert.ok(await preview.getByRole("button", { name: "儲存名片設定（預覽停用）" }).isDisabled());
  assert.ok(await preview.getByRole("button", { name: "新增客戶", exact: true }).isDisabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button("關閉房仲預覽").click();
  assert.equal(await preview.count(), 0);
  console.log("PASS: founder MFA-only preview forms at 390px, production actions disabled");
  const quickNav = page.getByRole("navigation", { name: "創辦人快速導覽" });
  await quickNav.waitFor();
  assert.equal(await quickNav.getByRole("link").count(), 7);
  assert.equal(
    await quickNav.getByRole("link", { name: "Carina 授權" }).getAttribute("href"),
    "#founder-carina",
  );
  const carinaPanel = page.locator("#founder-carina");
  await carinaPanel.locator("summary").filter({ hasText: "配對 Dot 安全連接器" }).click();
  assert.ok(await carinaPanel.getByRole("button", { name: "授權 Carina 24 小時" }).isDisabled());
  assert.ok(await carinaPanel.getByRole("checkbox").isDisabled());
  await carinaPanel.locator("summary").filter({ hasText: "配對 Dot 安全連接器" }).click();
  console.log("PASS: Carina delegation starts locked without a confirmed fingerprint");
  const navButtons = await quickNav.getByRole("link").evaluateAll((links) =>
    links.map((link) => ({
      width: link.getBoundingClientRect().width,
      height: link.getBoundingClientRect().height,
    })),
  );
  assert.ok(navButtons.every((b) => b.height >= 44 && Math.abs(b.width - navButtons[0].width) < 1));
  for (const href of await quickNav
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")))) {
    assert.equal(await page.locator(href).count(), 1);
  }
  console.log("PASS: founder 3.0 scoped module navigation at 390px");
  const directory = page.getByRole("region", { name: "會員查詢" });
  const typing = directory.getByLabel("會員名稱或 UUID");
  await typing.fill("中區正在輸入");
  const original = await typing.elementHandle();
  await typing.evaluate((e) => {
    e.focus();
    e.setSelectionRange(2, 2);
  });
  // Include a full 30s background permission check.
  await page.waitForTimeout(33500);
  assert.deepEqual(
    await original.evaluate((e) => [
      e.isConnected,
      document.activeElement === e,
      e.selectionStart,
      e.value,
    ]),
    [true, true, 2, "中區正在輸入"],
  );
  console.log("PASS: focus and selection survive the background MFA recheck");
  await directory.getByLabel("會員名稱或 UUID").fill(target);
  await directory.getByRole("button", { name: "搜尋會員" }).click();
  await directory.getByText("UUID：" + target, { exact: true }).waitFor();
  assert.equal(await directory.getByText("搜尋結果：1 筆").count(), 1);
  assert.equal(await directory.getByText(target + "@example.test").count(), 0);
  async function updateStatus(action, reason, expected) {
    const control = directory.getByRole("button", { name: action, exact: true });
    await directory.getByLabel("狀態異動原因").fill(reason);
    assert.ok(await control.isDisabled());
    await directory.getByRole("checkbox", { name: "確認會員身分及狀態異動" }).check();
    await control.click();
    await directory.getByText(expected, { exact: true }).waitFor({ timeout: 45000 });
    await page.getByText("原因：" + reason, { exact: true }).waitFor({ timeout: 45000 });
  }
  await updateStatus("停權會員", "CI suspension", "帳號已停用");
  await updateStatus("恢復會員", "CI restoration", "帳號正常");
  console.log("PASS: founder member status confirmation, restoration and audit");
  await directory.getByLabel("會員名稱或 UUID").fill("no such CI member xyz");
  await directory.getByRole("button", { name: "搜尋會員" }).click();
  await directory.getByText("搜尋結果：0 筆").waitFor();
  console.log("PASS: founder member search, empty result and minimal projection at 390px");
  const operations = page.getByRole("region", { name: "房仲及物件查詢" });
  const operationsInput = operations.getByLabel("房仲名稱、公司、物件標題或 UUID");
  const operationsButton = operations.getByRole("button", { name: "查詢營運資料" });
  await operationsInput.fill("CI brokerage");
  await operationsButton.click();
  await operations.getByText("資格：已核准", { exact: true }).first().waitFor();
  await operationsInput.fill("12345678-1234-4234-8234-000000000001");
  await operationsButton.click();
  await operations.getByText("物件結果：1 筆", { exact: true }).waitFor();
  await operations.getByText("刊登狀態：已上架", { exact: true }).waitFor();
  assert.equal(await operations.getByText("合成路段").count(), 0);
  const listingId = "12345678-1234-4234-8234-000000000001";
  const publicListing = async () =>
    (await fetch(api + "/rest/v1/public_property_listings?id=eq." + listingId)).json();
  assert.equal((await publicListing()).length, 1);
  await operations.getByText("目前公開", { exact: true }).waitFor();
  async function moderate(action, reason, expected) {
    const control = operations.getByRole("button", { name: action, exact: true });
    await operations.getByLabel("物件處分原因").fill(reason);
    assert.ok(await control.isDisabled());
    await operations.getByRole("checkbox", { name: "確認物件及處分內容" }).check();
    await control.click();
    await operations.getByText(expected, { exact: true }).waitFor({ timeout: 45000 });
    await operations.getByText("處分原因：" + reason, { exact: true }).waitFor();
    await operations.getByText("刊登狀態：已下架", { exact: true }).waitFor();
    assert.equal((await publicListing()).length, 0);
  }
  await moderate("強制下架並封鎖", "CI listing block", "刊登已封鎖");
  await moderate("解除刊登封鎖", "CI listing release", "刊登未封鎖");
  console.log("PASS: founder listing block, release, public isolation and moderation audit");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: founder agent and listing operations search at 390px");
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
  assert.equal(await page.locator("#founder-carina").count(), 0);
  assert.equal(await billing.count(), 0);
  assert.equal(await metrics.count(), 0);
  assert.equal(await directory.count(), 0);
  assert.equal(await operations.count(), 0);
  assert.equal(await page.getByText("CI billing draft").count(), 0);
  assert.equal(await page.getByText("原因：CI founder grant").count(), 0);
  assert.equal(await button("開啟房仲預覽").count(), 0);
  console.log("PASS: ordinary admin cannot see founder HQ or audit after account switch");
  // Exercise the isolated RPC boundary independently of whether the UI hides controls.
  async function sessionFor(member) {
    const response = await fetch(api + "/__test/session?member=" + member);
    assert.equal(response.status, 200);
    return response.json();
  }
  async function rpc(name, session, body) {
    const headers = { "Content-Type": "application/json" };
    if (session) headers.Authorization = "Bearer " + session.access_token;
    return fetch(api + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }
  const founderSession = await sessionFor("founder");
  const overview = () =>
    rpc("platform_founder_overview", founderSession, {
      _expected: founderSession.user.id,
    });
  const passwordOnly = await sessionFor("founder&aal=aal1");
  const deniedAccess = await rpc("current_platform_founder", passwordOnly, {});
  assert.equal(deniedAccess.status, 200);
  assert.equal(await deniedAccess.json(), false);
  const ownerId = passwordOnly.user.id;
  for (const [name, body] of [
    ["platform_founder_overview", { _expected: ownerId }],
    ["search_founder_members", { _expected: ownerId, _query: target }],
    ["search_founder_operations", { _expected: ownerId, _query: "CI" }],
    [
      "manage_platform_admin",
      { _expected: ownerId, _target: target, _grant: true, _reason: "CI AAL1" },
    ],
    [
      "set_founder_member_status",
      {
        _expected: ownerId,
        _target: target,
        _from: "active",
        _to: "suspended",
        _reason: "CI AAL1",
      },
    ],
    [
      "set_founder_listing_block",
      { _expected: ownerId, _listing: listingId, _block: true, _reason: "CI AAL1" },
    ],
  ]) {
    assert.equal((await rpc(name, passwordOnly, body)).status, 403, name + " AAL1");
  }
  await login("founder", "aal1");
  await page.getByRole("heading", { name: "個人找房中心" }).waitFor();
  assert.equal(await heading.count(), 0);
  assert.equal(await page.locator("#founder-carina").count(), 0);
  assert.equal(await metrics.count(), 0);
  assert.equal(await page.getByText("原因：CI founder grant").count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await button("開啟房仲預覽").count(), 0);
  assert.equal(await page.getByRole("navigation", { name: "創辦人快速導覽" }).count(), 0);
  console.log("PASS: password-only founder denied HQ and privileged RPCs at 390px");
  await login("founder");
  await heading.waitFor({ timeout: 45000 });
  const beforeResponse = await overview();
  assert.equal(beforeResponse.status, 200);
  const before = await beforeResponse.json();
  assert.equal(before.audit.length, 4);
  for (const member of ["a", "agent", "admin", "target"]) {
    const session = await sessionFor(member);
    for (const expected of [session.user.id, founderSession.user.id]) {
      const read = await rpc("platform_founder_overview", session, { _expected: expected });
      assert.equal(read.status, 403, member + " overview");
      const search = await rpc("search_founder_members", session, {
        _expected: expected,
        _query: target,
      });
      assert.equal(search.status, 403, member + " directory");
      const operationsRead = await rpc("search_founder_operations", session, {
        _expected: expected,
        _query: "CI",
      });
      assert.equal(operationsRead.status, 403, member + " operations");
      const block = await rpc("set_founder_listing_block", session, {
        _expected: expected,
        _listing: listingId,
        _block: true,
        _reason: "CI rejected moderation",
      });
      assert.equal(block.status, 403, member + " moderation");
      const statusChange = await rpc("set_founder_member_status", session, {
        _expected: expected,
        _target: target,
        _from: "active",
        _to: "suspended",
        _reason: "CI rejected suspension",
      });
      assert.equal(statusChange.status, 403, member + " suspension");
      const write = await rpc("manage_platform_admin", session, {
        _expected: expected,
        _target: target,
        _grant: true,
        _reason: "CI rejected escalation",
      });
      assert.equal(write.status, 403, member + " grant");
    }
  }
  const anonymous = await rpc("platform_founder_overview", null, {
    _expected: founderSession.user.id,
  });
  assert.equal(anonymous.status, 401);
  const stale = await rpc("manage_platform_admin", founderSession, {
    _expected: target,
    _target: target,
    _grant: true,
    _reason: "CI stale session",
  });
  assert.equal(stale.status, 403);
  const afterResponse = await overview();
  assert.equal(afterResponse.status, 200);
  const after = await afterResponse.json();
  assert.equal(after.admins, before.admins);
  assert.deepEqual(after.audit, before.audit);
  console.log("PASS: founder RPC isolation, spoofed owner and rejected writes leave audit intact");
  for (const member of ["a", "agent", "target"]) {
    await login(member);
    await page.getByRole("heading", { name: "個人找房中心" }).waitFor();
    assert.equal(await heading.count(), 0);
    assert.equal(await page.locator("#founder-carina").count(), 0);
    assert.equal(await page.getByText("原因：CI founder grant").count(), 0);
  }
  await login("founder");
  await heading.waitFor({ timeout: 45000 });
  await page.getByText("原因：CI founder grant", { exact: true }).waitFor();
  await page.getByText("原因：CI founder revoke", { exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS: founder audit restored only after authorized account switch");
  // Isolated mock fixture only: no production application or role changes.
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await fetch(api + "/__test/qualification-fixture", { method: "POST" });
  const applicant = await sessionFor("a");
  const application = await fetch(api + "/rest/v1/agent_applications", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + applicant.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      user_id: applicant.user.id,
      brokerage_name: "CI Review Brokerage",
      branch_name: "CI Branch",
      brokerage_license_number: "CI-L",
      credential_type: "agent",
      credential_number: "CI-C",
      contact_email: "review@example.test",
      contact_phone: "000",
    }),
  });
  assert.equal(application.status, 201);
  await login("founder", "aal1");
  await page.getByRole("heading", { name: "個人找房中心" }).waitFor();
  assert.equal(await button("開啟房仲審核").count(), 0);
  await login("founder");
  await button("開啟房仲審核").click();
  const reviewHeading = page.getByRole("heading", { name: "創辦人｜房仲審核後台" });
  await reviewHeading.waitFor();
  await page.getByText("CI Review Brokerage｜pending").waitFor();
  await page.getByLabel("審核結果").selectOption("needs_revision");
  await page.getByLabel("原因（拒絕及補件必填）").fill("CI founder review note");
  await button("確認審核").click();
  await page.getByText("CI Review Brokerage｜needs_revision").waitFor();
  await page.getByText(/CI founder review note.*審核者/).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await login("a");
  await page.getByRole("heading", { name: "個人找房中心" }).waitFor();
  assert.equal(await button("開啟房仲審核").count(), 0);
  assert.equal(await reviewHeading.count(), 0);
  console.log("PASS: 390px MFA founder review and audit, AAL1 and consumer denied");
} finally {
  await fetch(api + "/__test/reset", { method: "POST" });
  await browser.close();
}
