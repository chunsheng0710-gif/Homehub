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
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await fetch(api + "/__test/listing-fixture", { method: "POST" });
  const listingOwner = await login("agent");
  await page.getByRole("link", { name: "刊登物件", exact: true }).click();
  const upload = button("下一步 · 填寫物件資料");
  await upload.waitFor();
  assert.ok(
    await upload.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return (
        rect.top >= 0 &&
        rect.bottom <= innerHeight - 64 &&
        el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
      );
    }),
    "photo upload must be reachable above mobile navigation without scrolling",
  );
  assert.ok(await page.getByLabel("物件標題").isHidden());
  await upload.click();
  await page.getByLabel("物件標題").fill("CI unsaved");
  await button("1 · 照片").click();
  assert.ok(await page.getByLabel("物件標題").isHidden());
  await button("2 · 資料").click();
  const warning = page.waitForEvent("dialog").then(async (d) => {
    assert.match(d.message(), /未儲存/);
    await d.dismiss();
  });
  await button("取消").click();
  await warning;
  assert.equal(await page.getByLabel("物件標題").inputValue(), "CI unsaved");
  await page.getByRole("heading", { name: "刊登額度" }).waitFor();
  await page.getByText(/可用額度 15 件｜剩餘 15 件/).waitFor();
  for (const mode of ["sale", "rent"]) {
    if (mode === "rent") {
      await button("已上架").click();
      await page.locator("article").filter({ hasText: "CI lifecycle sale" }).waitFor();
      await button("新增物件").click();
      await upload.click();
    }
    await page.getByLabel("交易類型").selectOption(mode);
    await page.getByLabel("物件標題").fill("CI lifecycle " + mode);
    await page.getByLabel("公開路段（勿填門牌）").fill("合成路");
    await page.getByLabel("行政區").selectOption("西屯區");
    await page.getByLabel("完整地址（非公開）").fill("Synthetic private address");
    await page
      .getByLabel(mode === "sale" ? "總價（萬元）" : "月租（元）")
      .fill(mode === "sale" ? "1280.5001" : "20000");
    await page.locator("input[name=area_ping]").fill("20");
    await button("預覽物件").click();
    assert.ok(!(await page.getByText(/私人預覽/).innerText()).includes("Synthetic private"));
    await button("儲存物件").click();
    const card = page.locator("article").filter({ hasText: "CI lifecycle " + mode });
    const publish = card.getByRole("button", { name: "上架", exact: true });
    await publish.waitFor();
    await page.waitForFunction(
      () =>
        document.activeElement?.tagName === "ARTICLE" &&
        document.activeElement.textContent.includes("CI lifecycle"),
    );
    assert.equal(await button("全部").getAttribute("aria-pressed"), "true");
    await card.getByText("尚無就緒照片").waitFor();
    await card.getByText(/請勾選下方授權聲明/).waitFor();
    await button("繼續刊登 · 1 件草稿").click();
    await card.getByText("尚無就緒照片").waitFor();
    await button("全部").click();
    await publish.waitFor();
    assert.match(await card.innerText(), mode === "sale" ? /12,805,001/ : /20,000/);
    assert.ok(await publish.isDisabled());
    await card.getByLabel(/我已取得本物件刊登委託/).check();
    await card.getByText(/已勾選授權/).waitFor();
    await publish.click();
    await card.getByRole("button", { name: "下架", exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.getByText(/可用額度 15 件｜剩餘 13 件/).waitFor();
  const sale = page.locator("article").filter({ hasText: "CI lifecycle sale" });
  const studio = sale.getByRole("button", { name: /Studio ·/ });
  await studio.click();
  assert.ok(await button("製作預覽").isDisabled());
  await sale.getByLabel(/我已取得所選素材/).check();
  const picture = sale.getByAltText("行銷海報預覽");
  for (const [theme, format, w, h] of [
    ["深海軍藍", "IG · Threads", 1080, 1350],
    ["純白建築", "限時動態", 1080, 1920],
    ["黑金典藏", "LINE 方形", 1080, 1080],
    ["暖調日光", "A4 直式", 1654, 2339],
    ["商務曜藍", "LINE 方形", 1080, 1080],
  ]) {
    await sale.getByLabel("海報風格").selectOption(theme);
    await sale.getByLabel("輸出尺寸").selectOption(format);
    await button("製作預覽").click();
    await picture.waitFor();
    assert.deepEqual(
      await picture.evaluate(async (img) => {
        await img.decode();
        return [img.naturalWidth, img.naturalHeight];
      }),
      [w, h],
    );
  }
  const dl = page.waitForEvent("download");
  await button("下載 PNG 海報").click();
  assert.match((await dl).suggestedFilename(), /1080x1080.png$/);
  await sale.getByLabel(/使用公開封面/).check();
  assert.ok(await button("製作預覽").isDisabled());
  await sale.getByLabel(/我已取得所選素材/).check();
  await button("製作預覽").click();
  await sale.getByText(/請確認物件仍公開且有可用封面/).waitFor();
  const basePhoto = "**/api/listing-photos/**";
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 180;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#85aabc";
    ctx.fillRect(0, 0, 300, 180);
    return c.toDataURL().split(",")[1];
  });
  await page.route(basePhoto, (r) =>
    r.request().url().endsWith("/main")
      ? r.fulfill({ body: Buffer.from(png, "base64"), contentType: "image/png" })
      : r.fulfill({ json: { ids: ["00000000-0000-4000-8000-000000000001"] } }),
  );
  await button("製作預覽").click();
  await picture.waitFor();
  await page.unroute(basePhoto);
  await button("下載 PNG 海報").click();
  await sale.getByText(/請確認物件仍公開且有可用封面/).waitFor();
  assert.equal(await picture.count(), 0);
  console.log("PASS Studio sizes, themes, download, consent, synthetic cover and stale refusal");
  await login("a");
  const match = page.getByRole("button", { name: /Match · 反向找房/ });
  await match.click();
  await page.getByLabel("目標縣市").selectOption("台中市");
  await page.getByLabel("目標行政區").selectOption("西屯區");
  await page.getByLabel("預算上限（萬元）").fill("1300");
  await page.getByLabel(/我同意向有符合物件/).check();
  await button("發布匿名需求").click();
  await button("結束並刪除需求").waitFor();
  await login("b");
  await match.click();
  await button("發布匿名需求").waitFor();
  assert.equal(await button("結束並刪除需求").count(), 0);
  await login("agent");
  await page.goto(base + "/agent");
  await sale.getByRole("button", { name: /Match · 找合適買方/ }).click();
  await button("推薦這間物件").click();
  await sale.getByText("已送出推薦").waitFor();
  assert.equal(await button("推薦這間物件").count(), 0);
  await login("a");
  await match.click();
  await button("接受推薦").click();
  await page.getByRole("link", { name: "聯絡房仲或預約看房" }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button("略過").click();
  await page.getByText(/尚無符合且公開的推薦/).waitFor();
  page.once("dialog", (d) => d.accept());
  await button("結束並刪除需求").click();
  await button("發布匿名需求").waitFor();
  console.log("PASS Match buyer isolation, listing recommendation, accept, dismiss, erase");
  await login("agent");
  await page.goto(base + "/agent");
  await sale.getByRole("button", { name: "下架", exact: true }).click();
  await sale.getByRole("button", { name: "編輯物件", exact: true }).click();
  assert.equal(await page.getByLabel("總價（萬元）").inputValue(), "1280.5001");
  await page.getByLabel("物件標題").fill("CI lifecycle edited");
  await button("預覽物件").click();
  assert.ok(!(await page.getByText(/私人預覽/).innerText()).includes("Synthetic private"));
  await button("儲存物件").click();
  await page.getByRole("heading", { name: "CI lifecycle edited" }).waitFor();
  const publishWithRights = async (listingId) => {
    const response = await fetch(api + "/rest/v1/property_listings?id=eq." + listingId, {
      headers: { Authorization: "Bearer " + listingOwner.access_token },
    });
    const [row] = await response.json();
    assert.ok(row.updated_at);
    return rpc(listingOwner, "av_ad_publish", {
      _expected: listingOwner.user.id,
      _listing_id: listingId,
      _version: row.updated_at,
      _rights: "mandate-signed-ad-v2",
    });
  };
  const quotaIds = [];
  for (let n = 0; n < 14; n++) {
    const response = await rpc(listingOwner, "save_listing_draft", {
      _listing_id: null,
      _fields: {
        title: "CI quota " + n,
        transaction_type: "sale",
        price_twd: 1000000,
        area_ping: 20,
      },
      _exact_address: "Synthetic quota address",
    });
    assert.equal(response.status, 200);
    const listingId = await response.json();
    quotaIds.push(listingId);
    if (n === 0)
      assert.equal(
        (
          await rpc(listingOwner, "set_listing_publication", {
            _listing_id: listingId,
            _publish: true,
          })
        ).status,
        403,
      );
    assert.equal((await publishWithRights(listingId)).status, 200);
  }
  const overflow = await rpc(listingOwner, "save_listing_draft", {
    _listing_id: null,
    _fields: {
      title: "CI overflow",
      transaction_type: "sale",
      price_twd: 1000000,
      area_ping: 20,
    },
    _exact_address: "Synthetic overflow address",
  });
  assert.equal(overflow.status, 200);
  assert.equal((await publishWithRights(await overflow.json())).status, 403);
  await page.reload();
  await page.getByText(/可用額度 15 件｜剩餘 0 件/).waitFor();
  const edited = page.locator("article").filter({ hasText: "CI lifecycle edited" });
  await edited.getByLabel(/我已取得本物件刊登委託/).check();
  await edited.getByText(/刊登額度已滿/).waitFor();
  assert.ok(await edited.getByRole("button", { name: "上架", exact: true }).isDisabled());
  await page
    .locator("article")
    .filter({ hasText: "CI quota 13" })
    .getByRole("button", { name: "下架", exact: true })
    .click();
  await page.getByText(/可用額度 15 件｜剩餘 1 件/).waitFor();
  await edited.getByLabel(/我已取得本物件刊登委託/).check();
  assert.ok(await edited.getByRole("button", { name: "上架", exact: true }).isEnabled());
  for (const listingId of quotaIds.slice(0, 13)) {
    assert.equal(
      (
        await rpc(listingOwner, "set_listing_publication", {
          _listing_id: listingId,
          _publish: false,
        })
      ).status,
      200,
    );
  }
  await page.reload();
  await page.getByText(/已上架 1 件｜可用額度 15 件/).waitFor();
  assert.equal(await edited.getByLabel(/我已取得本物件刊登委託/).isChecked(), false);
  assert.ok(await edited.getByRole("button", { name: "上架", exact: true }).isDisabled());
  console.log("PASS: 390px quota boundary 15 and slot release");
  await fetch(api + "/__test/listing-fixture?expired=1", { method: "POST" });
  await page.reload();
  await page.getByText(/目前沒有有效刊登優惠/).waitFor();
  await edited.getByLabel(/我已取得本物件刊登委託/).check();
  assert.ok(
    await page
      .locator("article")
      .filter({ hasText: "CI lifecycle edited" })
      .getByRole("button", { name: "上架", exact: true })
      .isDisabled(),
  );
  await page
    .locator("article")
    .filter({ hasText: "CI lifecycle rent" })
    .getByRole("button", { name: "下架", exact: true })
    .click();
  await page.getByText(/已上架 0 件｜可用額度 0 件/).waitFor();
  await login("otherAgent");
  await page.goto(base + "/agent");
  await page.getByText("目前沒有符合條件的物件。").waitFor();
  assert.equal(await page.locator("article").count(), 0);
  await login("a");
  await page.goto(base + "/agent");
  await page.getByRole("alert").filter({ hasText: "無法讀取後台" }).waitFor();
  assert.equal(await button("新增物件").count(), 0);
  assert.ok(listingOwner.user.id === agent);
  console.log(
    "PASS: 390px agent sale/rent create, publish, edit, expiry, unpublish and account isolation",
  );
  await fetch(api + "/__test/member-reset", { method: "POST" });
  await fetch(api + "/__test/qualification-fixture", { method: "POST" });
  const applicant = await login("a");
  for (const [label, value] of [
    ["仲介公司名稱", "CI brokerage qualification"],
    ["分店名稱", "CI branch"],
    ["仲介業許可字號", "合成地字第1234506789號"],

    ["證照字號", "CI-456"],
    ["聯絡信箱", "qualification@example.test"],
    ["聯絡電話", "0900000000"],
  ]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByLabel("證照類別").selectOption("不動產經紀營業員");
  const company = await page.getByLabel("仲介公司名稱").elementHandle();
  await company.evaluate((e) => {
    e.focus();
    e.setSelectionRange(2, 2);
  });
  const refresh = page.waitForResponse(
    (r) =>
      r.request().resourceType() === "fetch" &&
      r.url().startsWith(base + "/") &&
      r.request().method() === "GET",
    { timeout: 10000 },
  );
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await refresh;
  await page.waitForLoadState("networkidle");
  assert.deepEqual(
    await company.evaluate((e) => [
      e.isConnected,
      document.activeElement === e,
      e.selectionStart,
      e.value,
    ]),
    [true, true, 2, "CI brokerage qualification"],
  );
  console.log("PASS: applicant focus, cursor and form after visibility refresh");
  await button("送出資格申請").click();
  await page.getByText("申請狀態：審核中", { exact: true }).waitFor();
  assert.equal(await button("送出資格申請").count(), 0);
  assert.equal(
    (
      await rpc(applicant, "review_agent_application", {
        _application_id: "86000000-0000-4000-8000-000000000001",
        _new_status: "approved",
        _note: "",
      })
    ).status,
    403,
  );
  await login("admin");
  await page.getByRole("heading", { name: "管理員｜房仲審核後台" }).waitFor();
  await page.getByLabel("審核結果").selectOption("needs_revision");
  await page.getByLabel("原因（拒絕及補件必填）").fill("CI revision required");
  await button("確認審核").click();
  await page.getByRole("heading", { name: "CI brokerage qualification｜needs_revision" }).waitFor();
  await login("a");
  await page.getByText("申請狀態：待補件", { exact: true }).waitFor();
  await page.getByLabel("公司識別方式").selectOption("tax");
  await page.getByLabel("公司統編").fill("01234567");
  await page.getByLabel("證照字號").fill("CI-789");
  await button("補件並重新送審").click();
  await page.getByText("申請狀態：審核中", { exact: true }).waitFor();
  await login("admin");
  await page.getByText(/統編：01234567/).waitFor();
  for (const k of ["business", "permit", "credential", "employment"])
    await page.locator('input[name="' + k + '"]').check();
  await page.getByLabel("官方許可字號").fill("合成地字第1234506789號");
  await page.getByLabel("查核依據").fill("isolated fixture");
  await page.getByLabel("證照有效期限").fill("2099-01-01");
  await page.getByLabel("審核結果").selectOption("approved");
  await button("確認審核").click();
  await page.getByText("創始房仲名額：1 / 30（90 天、15 件）").waitFor();
  await login("a");
  await page.getByText("申請狀態：已核准", { exact: true }).waitFor();
  await page.getByText(/創始房仲第 1 名｜免費 90 天｜同時刊登上限 15 件/).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await login("b");
  assert.equal(await page.getByText("申請狀態：已核准", { exact: true }).count(), 0);
  await button("送出資格申請").waitFor();
  await login("admin");
  await page.getByRole("heading", { name: "CI brokerage qualification｜approved" }).waitFor();
  assert.equal(await page.getByText("退回補正", { exact: true }).count(), 0);
  await login("founder");
  await button("開啟房仲審核").click();
  await page.locator("summary").filter({ hasText: "退回補正" }).click();
  await page.getByLabel(/補正原因（房仲可見/).fill("請更正公司登記全名");
  page.once("dialog", (dialog) => dialog.accept());
  await button("確認退回補正").click();
  await page.getByRole("heading", { name: "CI brokerage qualification｜needs_revision" }).waitFor();
  await login("a");
  await page.getByText("上次審核意見：請更正公司登記全名").waitFor();
  await page.getByLabel("仲介公司名稱").fill("CI corrected agency");
  await page.getByLabel("證照字號").fill("CI-900");
  await button("補件並重新送審").click();
  await page.getByText("申請狀態：審核中", { exact: true }).waitFor();
  await login("admin");
  await page.getByRole("heading", { name: "CI corrected agency｜pending" }).waitFor();
  await page.getByText(/證照：.*CI-900/).waitFor();
  console.log(
    "PASS: 390px qualification, revision, approval, founder return and account isolation",
  );
} finally {
  await browser.close();
}
