import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";
const id = "12345678-1234-4234-8234-000000000001";
const taichungDistricts = [
  ["xitun", "西屯區"],
  ["nantun", "南屯區"],
  ["beitun", "北屯區"],
  ["west", "西區"],
  ["north", "北區"],
  ["taiping", "太平區"],
  ["central", "中區"],
  ["east", "東區"],
  ["south", "南區"],
  ["fengyuan", "豐原區"],
  ["dongshi", "東勢區"],
  ["dajia", "大甲區"],
  ["qingshui", "清水區"],
  ["shalu", "沙鹿區"],
  ["wuqi", "梧棲區"],
  ["houli", "后里區"],
  ["shengang", "神岡區"],
  ["tanzi", "潭子區"],
  ["daya", "大雅區"],
  ["xinshe", "新社區"],
  ["shigang", "石岡區"],
  ["waipu", "外埔區"],
  ["daan", "大安區"],
  ["wuri", "烏日區"],
  ["dadu", "大肚區"],
  ["longjing", "龍井區"],
  ["wufeng", "霧峰區"],
  ["dali", "大里區"],
  ["heping", "和平區"],
];
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === base || origin === api ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const control = async (path) => {
    const response = await fetch(api + path, { method: "POST" });
    assert.equal(response.status, 200);
  };
  const visible = async (locator) => locator.waitFor({ state: "visible", timeout: 45000 });
  async function noOverflow() {
    assert.equal(await page.evaluate(() => window.innerWidth), 390);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
  await control("/__test/reset");
  await page.goto(base + "/");
  await visible(page.getByRole("link", { name: "ARELVONI 寓序里 首頁" }).first());
  assert.match(await page.title(), /ARELVONI 寓序里/);
  assert.equal(await page.locator('link[rel="icon"]').getAttribute("href"), "/favicon.svg");
  await noOverflow();
  const focus = page.getByRole("region", { name: "焦點物件" });
  const firstSpotlight = focus.locator("article").first();
  await visible(firstSpotlight.getByText("100萬", { exact: true }));
  await visible(firstSpotlight.getByRole("link", { name: "登入以收藏" }));
  assert.equal(
    await firstSpotlight.locator('a[href^="/property/"]').getAttribute("href"),
    "/property/" + id,
  );
  assert.ok(
    await firstSpotlight.evaluate(
      (card) => card.getBoundingClientRect().bottom <= innerHeight - 64,
    ),
  );
  await visible(page.getByRole("heading", { name: "精選推薦" }));
  await visible(page.getByRole("heading", { name: "最新出租物件" }));
  const homeLinks = await page
    .locator('.home-showcase a[href^="/property/"]')
    .evaluateAll((nodes) => nodes.map((n) => n.href));
  assert.equal(homeLinks.length, new Set(homeLinks).size);
  assert.equal(homeLinks.length, 10);
  await focus.getByRole("button", { name: "下一間" }).click();
  await visible(focus.getByText("2 / 3"));
  await page.locator(".home-search").getByRole("button", { name: "租屋", exact: true }).click();
  await visible(focus.getByText("NT$20,000/月", { exact: true }));
  assert.equal(await focus.locator("article").count(), 1);
  await page.locator(".home-search").getByRole("button", { name: "買屋", exact: true }).click();
  await visible(firstSpotlight.getByText("100萬", { exact: true }));
  assert.equal(await page.locator('img[src*="residence"]').count(), 0);
  await visible(page.getByText("公開測試準備中", { exact: false }));
  await visible(page.getByText("照片上傳狀態請見房仲後台", { exact: false }));
  assert.equal(await page.getByText("所有物件皆為虛構", { exact: false }).count(), 0);
  console.log("PASS: truthful Beta preparation and photo availability notice at 390px");
  console.log(
    "PASS: ARELVONI homepage branding, listing exposure, buy/rent switch and 390px layout",
  );
  await control("/__test/offline");
  await page.reload();
  await visible(page.getByText("暫時無法取得公開物件", { exact: true }));
  assert.equal(await page.locator(".home-card").count(), 0);
  await control("/__test/reset");
  await page.getByRole("button", { name: "重新載入", exact: true }).click();
  await visible(firstSpotlight.getByText("100萬", { exact: true }));
  await control("/__test/hide?id=12345678-1234-4234-8234-000000000025");
  await page.reload();
  await visible(firstSpotlight.getByText("100萬", { exact: true }));
  await page.locator(".home-search").getByRole("button", { name: "租屋", exact: true }).click();
  await visible(page.getByText("目前沒有公開出租物件"));
  assert.equal(await page.locator(".home-track").count(), 0);
  assert.equal(await page.getByText("CI 合成出租物件", { exact: true }).count(), 0);
  await control("/__test/reset");
  await page.reload();
  await visible(firstSpotlight.getByText("100萬", { exact: true }));
  console.log("PASS: home hides unavailable listings and recovers after retry");
  await page.getByRole("button", { name: "想住在哪裡？" }).click();
  const sheet = page.getByRole("dialog", { name: "找一個喜歡的地方" });
  await visible(sheet);
  assert.equal(await page.locator(".av-hero-form").count(), 1);
  await sheet.getByLabel("關鍵字").fill("左營");
  await sheet.getByRole("button", { name: /高雄市\s*左營區/ }).click();
  assert.equal(await sheet.getByLabel("行政區").inputValue(), "左營區");
  await sheet.getByRole("button", { name: "租屋", exact: true }).click();
  await sheet.getByRole("button", { name: "15,000 元" }).click();
  await noOverflow();
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow();
  console.log("PASS: ARELVONI 3.0 home responsive layout at 320/390/768/1440px");
  assert.equal(await page.locator("#market-heading").count(), 0);
  await page.locator('.res-tools a[href="/?view=loan"]').click();
  await visible(page.getByRole("heading", { name: "房貸試算", exact: true }));
  await visible(page.getByRole("img", { name: "頭期款與貸款比例圖" }));
  const loanRatio = page.getByLabel("貸款成數（%）");
  await page.waitForFunction(() => {
    const input = Array.from(document.querySelectorAll("input")).find((item) =>
      item.labels?.[0]?.textContent?.includes("貸款成數（%）"),
    );
    return input && !input.matches(":disabled");
  });
  await loanRatio.fill("60");
  await visible(page.getByText("貸款 60%", { exact: true }));
  await page.getByLabel("貸款成數（%）").fill("80");
  await page.getByLabel("年利率（%）").fill("0");
  await page.getByLabel("還款方式").selectOption("principal");
  await noOverflow();
  await page
    .getByRole("navigation", { name: "底部選單" })
    .getByRole("link", { name: "地圖" })
    .click();
  await visible(page.getByRole("heading", { name: "實價登錄成交行情" }));
  assert.equal(await page.locator('iframe, a[href*="lvr.land.moi.gov.tw"]').count(), 0);
  await visible(page.getByText(/沒有可用成交座標/));
  if (process.env.MARKET_OFFICIAL_ACCEPTANCE === "1") {
    const select = page.getByLabel("成交年度");
    await page.waitForFunction(() => {
      const select = document
        .querySelector("#market-heading")
        ?.closest("section")
        ?.querySelector("select");
      return select && !select.disabled && select.options.length > 1;
    });
    const market = page.getByRole("region", { name: "實價登錄成交行情" });
    const area = market.getByLabel("行情行政區");
    assert.equal(await area.locator("option").count(), 29);
    assert.equal(await market.locator("path[data-district]").count(), 29);
    const canvas = market.locator(".at-canvas > svg");
    const box = await canvas.boundingBox();
    assert.ok(box && box.height > 330);
    const sheet = market.getByRole("group", { name: "區域行情面板" });
    const badge = market.getByRole("button", { name: "西屯區區域摘要" });
    await visible(badge.getByText(/中位 28\.97/));
    await badge.click();
    assert.equal(await sheet.getAttribute("data-stage"), "2");
    await market.getByRole("button", { name: "收合一層" }).click();
    await market.getByRole("button", { name: "收合一層" }).click();
    assert.equal(await sheet.getAttribute("data-stage"), "0");
    await market.getByRole("button", { name: "展開一層" }).click();
    await market.getByRole("button", { name: "行政區列表" }).click();
    await market.getByLabel("搜尋縣市或行政區").fill("高雄市左營");
    await market.getByRole("button", { name: "左營區", exact: true }).click();
    await visible(market.getByText(/中位 33\.04/));
    await market.getByLabel("行情縣市").selectOption("台中市");
    await visible(badge);
    await market.getByRole("button", { name: "全螢幕", exact: true }).click();
    const fullMap = page.getByRole("dialog", { name: "全螢幕行政區地圖" });
    await visible(fullMap);
    await fullMap.getByLabel("全螢幕選區").selectOption("南屯區");
    await fullMap.getByRole("button", { name: "關閉", exact: true }).click();
    await fullMap.waitFor({ state: "hidden" });
    assert.equal(await area.inputValue(), "南屯區");
    await market.getByRole("button", { name: "放大地圖" }).click();
    await visible(market.getByText("全市 · 2×"));
    await market.getByRole("button", { name: "行政區列表" }).click();
    await market.getByRole("button", { name: "北屯區", exact: true }).click();
    assert.equal(await area.inputValue(), "北屯區");
    await visible(market.getByText(/中位 31\.38/));
    assert.equal(await select.inputValue(), "2026");
    for (const [label, route] of [
      ["出售開價", "buy"],
      ["月租開價", "rent"],
    ]) {
      await market.getByRole("button", { name: label }).click();
      const link = market.getByRole("link", { name: /查看北屯區/ });
      await visible(link);
      const target = new URL(await link.getAttribute("href"), base);
      assert.equal(target.pathname, "/" + route);
      assert.equal(target.searchParams.get("district"), "北屯區");
      assert.equal(await select.count(), 0);
    }
    await market.getByRole("button", { name: "歷史成交" }).click();
    const county = market.getByLabel("行情縣市");
    assert.equal(await county.locator("option").count(), 22);
    await county.selectOption("高雄市");
    await area.selectOption("左營區");
    await visible(market.locator('path[data-district="左營區"]'));
    assert.equal(await market.locator("path[data-district]").count(), 38);
    await visible(market.getByText(/中位 33\.04/));
    await county.selectOption("新竹市");
    await visible(market.getByText(/僅提供新竹市全市統計/));
    assert.equal(await market.locator(".at-badge strong").count(), 0);
    await county.selectOption("連江縣");
    await visible(market.locator('path[data-district="南竿鄉"]'));
    assert.equal(await area.locator("option").count(), 4);
    await visible(market.getByText(/無資料或未達 5 筆門檻/));
    await area.selectOption("北竿鄉");
    await select.selectOption("2024");
    await visible(market.getByText(/中位 29\.76/));
    await county.selectOption("台中市");
    await area.selectOption("西屯區");
    await select.selectOption("2025");
    await visible(market.getByRole("img", { name: "成交單價比較圖" }));
    await visible(market.getByText("成交樣本數：588", { exact: true }));
    await visible(market.getByText(/每坪加權均價：403,592 元/));
    await visible(market.getByText(/每坪中位數：296,717 元/));
    await market.getByLabel("成交建物型態").selectOption("1");
    await visible(market.getByText("成交樣本數：313", { exact: true }));
    await market.getByLabel("成交建物型態").selectOption("0");
    await select.selectOption("2020");
    await visible(market.getByText("成交樣本數：1610", { exact: true }));
    await select.selectOption("");
    assert.equal(await market.getByRole("img", { name: "成交單價比較圖" }).count(), 0);
    await visible(market.getByRole("status").getByText("請選擇年度"));
    console.log("PASS: official market exact values and year switching after hydration");
  } else {
    await visible(page.getByText("尚無可公開的成交行情資料", { exact: true }));
  }
  await visible(page.getByLabel("成交年度"));
  await noOverflow();
  console.log("PASS: market pilot state at 390px");
  await page.getByRole("link", { name: "← 返回首頁" }).click();
  await visible(page.locator(".home-search"));
  const tabBar = page.getByRole("navigation", { name: "底部選單" });
  await visible(tabBar);
  assert.deepEqual(
    (await tabBar.getByRole("link").allTextContents()).map((v) => v.trim()),
    ["首頁", "找房", "地圖", "收藏", "我的"],
  );
  assert.equal(await tabBar.getByRole("link").count(), 5);
  const homeTab = tabBar.getByRole("link", { name: "首頁", exact: true });
  assert.equal(await homeTab.getAttribute("aria-current"), "page");
  const tabBounds = await homeTab.boundingBox();
  assert.ok(tabBounds && tabBounds.width >= 44 && tabBounds.height >= 44);
  const accountEntry = page.locator("header").getByRole("link", { name: "登入或註冊" });
  await visible(accountEntry);
  assert.equal(await accountEntry.getAttribute("href"), "/login");
  const accountBounds = await accountEntry.boundingBox();
  assert.ok(accountBounds && accountBounds.width >= 44 && accountBounds.height >= 44);
  assert.equal(await page.locator("header").getByText("免費註冊", { exact: true }).count(), 0);
  await accountEntry.click();
  await page.waitForURL("**/login");
  await noOverflow();
  await visible(page.getByRole("heading", { name: "歡迎回來" }));
  await page.getByRole("button", { name: "免費註冊", exact: true }).click();
  await visible(page.getByRole("heading", { name: "建立會員帳號" }));
  await visible(page.getByLabel("再次輸入密碼"));
  await noOverflow();
  await page.getByRole("button", { name: "登入", exact: true, pressed: false }).click();
  await page.getByRole("button", { name: "忘記密碼？" }).click();
  await visible(page.getByRole("heading", { name: "重設密碼" }));
  await noOverflow();
  console.log("PASS: accessible account icon, registration and reset form navigation");
  let recoveryStatus = 400;
  await page.route("**/auth/v1/recover*", async (route) => {
    await route.fulfill({
      status: route.request().method() === "OPTIONS" ? 200 : recoveryStatus,
      headers: {
        "access-control-allow-origin": base,
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "content-type": "application/json",
      },
      body: JSON.stringify({ message: "synthetic account status", code: "user_not_found" }),
    });
  });
  await page.getByLabel("註冊時使用的電子信箱").fill("synthetic@example.test");
  const recoveryButton = page.getByRole("button", { name: "寄出密碼重設信" });
  await recoveryButton.click();
  await visible(page.getByRole("status").filter({ hasText: "如果這個信箱已註冊" }));
  recoveryStatus = 429;
  await recoveryButton.click();
  await visible(page.getByRole("alert").filter({ hasText: "寄送過於頻繁" }));
  await page.unroute("**/auth/v1/recover*");
  console.log("PASS: recovery account-status masking and rate-limit feedback");

  await page.goto(base + "/buy");
  await visible(page.getByText("CI 合成出售物件 01", { exact: true }));
  assert.equal(await page.locator("article").count(), 20);
  const emptyPhoto = page.locator("article .av-photo-empty").first();
  await visible(emptyPhoto);
  const emptyBounds = await emptyPhoto.boundingBox();
  assert.ok(emptyBounds && emptyBounds.height <= 160);
  console.log("PASS: compact honest photo placeholder leaves room for listing facts");
  await noOverflow();
  console.log("PASS: 390px purchase results, 20 rows, no horizontal overflow");
  const firstCard = page.locator("article").first();
  await firstCard.getByRole("button", { name: "快速預覽" }).click();
  const preview = page.getByRole("dialog", { name: "房源快速預覽" });
  await visible(preview);
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "hidden" });
  for (let n = 0; n < 4; n++)
    await page.locator("article").nth(n).getByRole("button", { name: "加入比較" }).click();
  assert.ok(
    await page.locator("article").nth(4).getByRole("button", { name: "加入比較" }).isDisabled(),
  );
  await page.getByRole("button", { name: "比較 4 件物件" }).click();
  const compare = page.getByRole("dialog", { name: "物件比較" });
  await visible(compare);
  assert.equal(await compare.getByRole("link", { name: "查看詳情" }).count(), 4);
  await noOverflow();
  await page.keyboard.press("Escape");
  await compare.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "清空", exact: true }).click();
  console.log("PASS: preview and 4-listing comparison limit");
  await page.getByLabel("排序").selectOption("price_asc");
  await visible(page.locator("article").first().getByText("CI 合成出售物件 01", { exact: true }));
  await page.getByRole("button", { name: "下一頁" }).click();
  await visible(page.getByText("CI 合成出售物件 21", { exact: true }));
  assert.equal(await page.locator("article").count(), 4);
  await page.getByRole("button", { name: "上一頁" }).click();
  await visible(page.getByText("CI 合成出售物件 01", { exact: true }));
  console.log("PASS: price sort and forward/back pagination");
  await page.getByRole("button", { name: "篩選", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await visible(dialog);
  await dialog.getByLabel("縣市").selectOption("高雄市");
  await dialog.getByLabel("行政區").selectOption("左營區");
  await dialog.getByRole("button", { name: /顯示 .*筆結果/ }).click();
  await visible(page.getByText("CI 合成出售物件 23", { exact: true }));
  assert.equal(await page.locator("article").count(), 2);
  await noOverflow();
  console.log("PASS: mobile filter sheet and city/district query");
  for (const city of ["台中市", "臺中市"]) {
    await page.goto(base + "/buy?city=" + encodeURIComponent(city) + "&district=xitun");
    await visible(page.getByText("CI 合成出售物件 01", { exact: true }));
    await visible(page.getByText("CI 合成出售物件 02", { exact: true }));
    await noOverflow();
  }
  console.log("PASS: both Taichung city spellings include legacy and canonical rows");
  await page.goto(base + "/rent");
  await visible(page.getByText("CI 合成出租物件", { exact: true }));
  assert.equal(await page.locator("article").count(), 1);
  await noOverflow();
  console.log("PASS: rental classification");
  let photoUnavailable = true;
  const photoUrl = base + "/api/listing-photos/" + id;
  await page.route(photoUrl, (route) =>
    route.fulfill({
      status: photoUnavailable ? 503 : 200,
      json: photoUnavailable ? { error: "offline" } : { ids: [] },
    }),
  );
  await page.goto(base + "/property/" + id);
  await visible(page.getByRole("heading", { name: "CI 合成出售物件 01" }));
  await visible(page.getByText(/暫時無法載入照片/));
  photoUnavailable = false;
  await page.getByRole("button", { name: "重試照片" }).click();
  await visible(page.getByText("尚無公開照片", { exact: true }));
  await visible(page.getByRole("heading", { name: "房屋資訊", exact: true }));
  assert.equal(await page.locator("#market-heading").count(), 0);
  const marketLink = new URL(
    await page.getByRole("link", { name: /查看.*行情地圖/ }).getAttribute("href"),
    base,
  );
  assert.equal(marketLink.origin, base);
  assert.equal(marketLink.searchParams.get("view"), "market");
  assert.ok(marketLink.searchParams.get("district"));
  await visible(page.getByRole("heading", { name: "房貸試算", exact: true }));
  await visible(page.getByText("完整地址與聯絡資訊暫不公開。", { exact: true }));
  await page.getByText("檢舉這筆物件或提出申訴").click();
  const report = page.getByRole("link", { name: "侵權檢舉", exact: true });
  assert.ok((await report.getAttribute("href")).includes(id));
  await page.getByText("檢舉這筆物件或提出申訴").click();
  await page.getByRole("button", { name: "產生分享文案" }).click();
  await visible(page.getByLabel("分享文案"));
  assert.match(
    await page.getByLabel("分享文案").inputValue(),
    /https:\/\/arelvoni\.onrender\.com\/property\//,
  );
  await visible(page.getByRole("img", { name: "物件分享卡與 QR Code" }));
  assert.match(
    await page.getByRole("link", { name: "儲存圖片分享卡" }).getAttribute("href"),
    /^data:image\/png;base64,/,
  );
  await noOverflow();
  await noOverflow();
  await control("/__test/hide?id=" + id);
  await visible(page.getByRole("heading", { name: "找不到公開物件" }));
  assert.equal(await page.getByRole("heading", { name: "CI 合成出售物件 01" }).count(), 0);
  const missing = await page.goto(base + "/property/" + id);
  assert.equal(missing.status(), 404);
  await visible(page.getByRole("heading", { name: "找不到公開物件" }));
  console.log("PASS: public detail, periodic unlisting recheck and direct HTTP 404");
  await control("/__test/reset");
  await page.goto(base + "/buy");
  await visible(page.getByText("CI 合成出售物件 01", { exact: true }));
  await control("/__test/offline");
  await page.reload();
  await visible(page.getByText("暫時無法取得公開物件", { exact: true }));
  assert.equal(await page.locator("article").count(), 0);
  await control("/__test/reset");
  await page.getByRole("button", { name: "重新查詢" }).click();
  await visible(page.getByText("CI 合成出售物件 01", { exact: true }));
  console.log("PASS: outage fails closed and retry restores results");
  // Keep the existing pagination, member and outage fixtures independent.
  await control("/__test/districts");
  try {
    assert.equal(taichungDistricts.length, 29);
    assert.equal(new Set(taichungDistricts.map(([slug]) => slug)).size, 29);
    for (const [index, [slug, name]] of taichungDistricts.entries()) {
      for (const [mode, label] of [
        ["buy", "出售"],
        ["rent", "出租"],
      ]) {
        const city = (index + (mode === "rent" ? 1 : 0)) % 2 ? "臺中市" : "台中市";
        const query = new URLSearchParams({ city, district: slug });
        const response = await page.goto(base + "/" + mode + "?" + query);
        assert.equal(response.status(), 200, mode + " " + name);
        const cards = page.locator("article");
        for (const spelling of ["台", "臺"]) {
          const title = "CI 區域 " + name + " " + label + " " + spelling;
          await visible(cards.getByText(title, { exact: true }));
        }
        assert.equal(await cards.count(), 2, mode + " " + name);
        assert.equal(new URL(page.url()).searchParams.get("district"), slug);
        await noOverflow();
        console.log("PASS: 390px " + mode + " " + name + " (both city spellings)");
      }
    }
    console.log("PASS: 29 Taichung districts x 2 transaction modes = 58 browser cases");
  } finally {
    await control("/__test/reset");
  }
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: "block",
  });
  try {
    await desktop.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === base || origin === api ? route.continue() : route.abort();
    });
    const wide = await desktop.newPage();
    for (const path of ["/", "/buy", "/rent", "/property/" + id, "/login"]) {
      await wide.goto(base + path);
      await visible(wide.getByRole("heading", { level: 1 }).first());
      assert.ok(
        await wide.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      );
      await visible(wide.getByRole("navigation", { name: "主選單" }));
      assert.equal(await wide.getByRole("navigation", { name: "底部選單" }).isVisible(), false);
    }
    console.log("PASS: 1440px desktop homepage, search, detail and login layouts");
  } finally {
    await desktop.close();
  }
} finally {
  await browser.close();
}
