// Requires loopback-only disposable PG, Storage, PostgREST, mock Auth, synthetic fixtures and a failed fourth thumbnail write.
// Seed the synthetic agent with brokerage_name 合成經紀業, credential_type 經紀人, credential_number 合成字第456號,
// branch_name 合成分店 and brokerage_license_number 合成地字第1234506789號. Apply ad-proof and permit before running.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";
const agent = "82000000-0000-4000-8000-000000000001";
if (
  process.env.ISOLATED_PHOTO_TEST !== "loopback-only" ||
  process.env.SUPABASE_URL !== "http://127.0.0.1:54321"
)
  throw Error("Requires disposable local stack");
const browser = await (process.env.ENGINE === "webkit" ? webkit : chromium).launch();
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
  async function login(member, target = "/agent") {
    const session = await (await fetch(api + "/__test/session?member=" + member)).json();
    await page.route(
      base + "/__local-login",
      (route) => route.fulfill({ contentType: "text/html", body: "<title>test</title>" }),
      { times: 1 },
    );
    await page.goto(base + "/__local-login");
    await page.evaluate(
      (s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)),
      session,
    );
    await page.goto(base + target);
  }
  async function noOverflow() {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  await control("/__test/reset");
  await control("/__test/member-reset");
  await control("/__test/listing-fixture");
  await login("agent");
  page.setDefaultTimeout(20000);
  await page.goto(base + "/account");
  await page.getByRole("link", { name: "刊登物件", exact: true }).click();
  assert.equal(await page.getByLabel("從相簿選取").count(), 0);
  await page.getByLabel("先選相簿照片").setInputFiles("fixture.jpg");
  await page.getByText(/待上傳 1 張/).waitFor();
  await button("下一步 · 填寫物件資料").click();
  await page.getByLabel("物件標題").fill("CI inline");
  await page.getByLabel("公開路段（勿填門牌）").fill("合成路");
  await page.getByLabel("行政區").selectOption("西屯區");
  await page.getByLabel("完整地址（非公開）").fill("Synthetic private address");
  await page.getByLabel("總價（萬元）").fill("1280.5001");
  await page.locator("input[name=area_ping]").fill("20");
  await button("預覽物件").click();
  await page.getByText(/1280.5001 萬元/).waitFor();
  assert.ok(!(await page.getByText(/私人預覽/).innerText()).includes("Synthetic private"));
  await button("2 · 資料").click();
  if (process.env.ENGINE === "webkit") {
    await page.getByLabel(/自動建立私人草稿/).check();
    await page.locator("input[name=area_ping]").focus();
    await page.locator("input[name=area_ping]").blur();
  } else await button("儲存私人草稿並上傳照片").click();
  const input = page.getByLabel("從相簿選取");
  await input.waitFor();
  await page.getByText("已上傳 1 / 1 張").waitFor();
  await page.getByText("物件照片（1/30）").waitFor();
  await input.waitFor();
  await input.setInputFiles(["fixture.png", "fixture.webp"]);
  await page.getByText("已上傳 2 / 2 張").waitFor();
  console.log("PASS three images");
  await page.getByText("物件照片（3/30）").waitFor();
  await noOverflow();
  await button("預覽縮圖").first().click();
  await page.getByAltText("物件照片預覽").evaluate((e) => e.decode());
  await button("收起縮圖").click();
  console.log("PASS private thumbnail");

  const auth = async (m) => ({
    Authorization:
      "Bearer " + (await (await fetch(api + "/__test/session?member=" + m)).json()).access_token,
    apikey: process.env.SUPABASE_PUBLISHABLE_KEY,
  });
  const a = await auth("agent"),
    b = await auth("otherAgent");
  const inventory = async (headers) =>
    (await fetch(api + "/rest/v1/listing_photos?order=position", { headers })).json();
  const drafts = async () =>
    (
      await fetch(api + "/rest/v1/property_listings?select=id,status,price_twd,title", {
        headers: a,
      })
    ).json();
  const listings = await drafts();
  assert.equal(listings.length, 1);
  const [{ id, status, price_twd }] = listings;
  assert.equal(status, "draft");
  assert.equal(price_twd, 12805001);
  const endpoint = base + "/api/listing-photos/" + id;
  const rows = await inventory(a);
  assert.equal(rows.length, 3);
  assert.deepEqual(await inventory(b), []);
  const storage = api + "/storage/v1/object/authenticated/listing-photos/" + rows[0].object_path;
  assert.equal((await fetch(storage, { headers: a })).status, 200);
  assert.ok(!(await fetch(storage, { headers: b })).ok);
  assert.equal((await fetch(endpoint)).status, 404);
  console.log("PASS private draft and cross-account storage");
  await button("設為封面").nth(2).click();
  await button("重新整理照片").click();
  assert.equal((await inventory(a))[0].id, rows[2].id);
  assert.equal(await page.getByLabel("物件標題").inputValue(), "CI inline");
  await button("2 · 資料").click();
  await button("預覽物件").click();
  await button("儲存物件").click();
  await button("複製為新草稿").click();
  await page.getByText(/已帶入格局/).waitFor();
  assert.equal(await page.getByLabel("完整地址（非公開）").inputValue(), "");
  assert.equal(await page.getByLabel("物件標題").inputValue(), "");
  assert.equal(await page.getByLabel("總價（萬元）").inputValue(), "1280.5001");
  await button("取消").click();
  assert.equal((await drafts()).length, 1);
  await page.getByText("物件成效", { exact: true }).click();
  await page.getByText("30 天瀏覽會員", { exact: true }).waitFor();
  console.log("PASS 5.4 safe copy, no draft on cancel and scoped metrics");
  await button("編輯物件").click();
  await page.getByLabel("物件標題").fill("CI revised");
  await button("1 · 照片").click();
  await page
    .getByRole("region", { name: "物件照片", exact: true })
    .getByRole("button", { name: "管理照片" })
    .click();
  await page.getByText("物件照片（3/30）").waitFor();
  assert.equal(await page.getByLabel("物件標題").inputValue(), "CI revised");
  await button("收合照片").click();
  await button("2 · 資料").click();
  await button("預覽物件").click();
  await button("儲存物件").click();
  await page.getByRole("heading", { name: "CI revised" }).waitFor();
  assert.deepEqual(await drafts(), [
    { id, status: "draft", price_twd: 12805001, title: "CI revised" },
  ]);
  console.log(
    "PASS account -> inline upload, same draft on edit, unsaved title preserved, no duplicate",
  );

  await page.evaluate(() => localStorage.clear());
  await page.goto(base + "/agent");
  await page.getByText("請先登入房仲帳號").waitFor();
  await login("agent");
  await button("上傳照片").click();
  const targets = page.getByRole("region", { name: "選擇上傳物件" });
  await targets.getByRole("button", { name: /3 \/ 30 張/ }).click();
  await page.getByText("物件照片（3/30）").waitFor();
  for (let i = 0; i < 3; i++) {
    await button("預覽縮圖").nth(i).click();
    await page.getByAltText("物件照片預覽").evaluate((e) => e.decode());
    await button("收起縮圖").click();
  }
  assert.deepEqual(
    (await inventory(a)).map((r) => r.id),
    [rows[2].id, rows[0].id, rows[1].id],
  );
  console.log("PASS re-login, three persisted previews and saved cover order");
  await button("關閉照片管理").click();
  // Synthetic loopback fixtures only. Exercise the real per-ad RPC before publication.
  async function checkAd(lid) {
    const rpc = async (headers, _op, _data = {}) => {
      const r = await fetch(api + "/rest/v1/rpc/av_ad_case", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ _lid: lid, _op, _data }),
      });
      const result = await r.json();
      assert.ok(r.ok, _op + " " + result.code);
      return result;
    };
    const initial = await rpc(a, "read");
    assert.equal(initial.valid, false);
    assert.equal(initial.visible, false);
    const end = new Date(Date.now() + 604800000).toISOString().slice(0, 10);
    await rpc(a, "submit", {
      snapshot: initial.baseHash,
      consent: "authorized-signed-v3",
      edition: false,
      version: initial.version,
      fields: {
        agency: "合成經紀業",
        branch: "合成分店",
        permit: "合成地字第1234506789號",
        broker: "合成員",
        cert: "合成字第456號",
        mode: "加盟經營",
        role: "broker",
        mandate: "TEST-M",
        signature: "TEST-S",
        signEnd: end,
        mandateEnd: end,
        brokerEnd: end,
      },
    });
    const founder = await auth("founder");
    const { version } = await rpc(founder, "inspect");
    const decision = {
      version,
      proof: "TEST-ONLY",
      checks: {
        agency: true,
        broker: true,
        brokerJob: true,
        mandate: true,
        signature: true,
        copy: true,
      },
    };
    await assert.rejects(rpc(a, "approve", decision), /42501/);
    await assert.rejects(rpc(await auth("founder&aal=aal1"), "approve", decision), /42501/);
    await rpc(founder, "approve", decision);
    assert.ok((await rpc(a, "read")).valid);
    console.log("PASS isolated ad review, owner and AAL1 blocked");
  }
  await checkAd(id);
  await page.getByLabel(/我已取得本物件刊登委託/).check();
  await button("上架").click();
  await button("下架").waitFor({ timeout: 5000 });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: ({ files }) => files[0].type === "image/png",
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ files, url, text }) => {
        if (url) {
          window.__shared = { url, text };
          return;
        }
        const bytes = new Uint8Array(await files[0].arrayBuffer());
        window.__poster = [...bytes.slice(0, 8)];
      },
    });
  });
  await page.getByText("分享物件與 QR 海報", { exact: true }).click();
  await button("產生分享文案").click();
  await button("系統分享").click();
  const shared = await page.evaluate(() => window.__shared);
  assert.ok(shared.url.endsWith("/property/" + id + "#s"));
  assert.ok(!shared.text.includes("Synthetic private") && !shared.text.includes("https://"));
  await button("分享 QR 海報").click();
  await page.waitForFunction(() => window.__poster);
  assert.deepEqual(await page.evaluate(() => window.__poster), [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(!(await page.getByLabel("分享文案").inputValue()).includes("Synthetic private"));
  console.log("PASS published dashboard share text and PNG, simulated device share");
  const published = await fetch(endpoint);
  assert.equal(published.status, 200);
  assert.deepEqual((await published.json()).ids, [rows[2].id, rows[0].id, rows[1].id]);
  for (const r of rows)
    for (const v of ["main", "thumb"]) {
      const res = await fetch(endpoint + "/" + r.id + "/" + v);
      assert.equal(res.status, 200);
      assert.match(res.headers.get("cache-control"), /no-store/);
      const image = Buffer.from(await res.arrayBuffer());
      assert.ok(image.length > 30 && !image.includes("private-test") && !image.includes("EXIF"));
    }
  console.log("PASS cover order, publication, six public variants, metadata");
  const shareText = await page.getByLabel("分享文案").inputValue();
  assert.ok(shareText.endsWith("/property/" + id + "#s"));
  await login("otherAgent", "/property/" + id + "#s");
  assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex");
  assert.ok(
    !(
      await page.locator('meta[property="og:description"]').last().getAttribute("content")
    ).includes("Synthetic private"),
  );
  const consent = page.getByRole("checkbox", { name: /按「記錄此次瀏覽」/ });
  await consent.waitFor();
  assert.ok(!(await consent.isChecked()));
  await consent.check();
  await button("記錄此次瀏覽").click();
  await page.getByText("已記錄瀏覽", { exact: true }).first().waitFor();
  const inquiry = await fetch(api + "/rest/v1/rpc/create_listing_inquiry", {
    method: "POST",
    headers: { ...b, "Content-Type": "application/json" },
    body: JSON.stringify({
      _expected: "82000000-0000-4000-8000-000000000002",
      _listing: id,
      _message: "synthetic inquiry",
      _consent: "inquiry-v1",
    }),
  });
  assert.ok(inquiry.ok);
  await login("agent");
  await page.getByText("物件成效", { exact: true }).click();
  await page.getByText(/自願記錄 1 人 · 後續詢問 1 人/).waitFor();
  await page.getByText(/分享後詢問比例 · 100.0%/).waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await button("標記已售").click();
  await button("上架").waitFor();
  await page.getByText(/房仲標記 · 已售/).waitFor();
  assert.equal((await fetch(endpoint)).status, 404);
  await page.getByLabel(/我已取得本物件刊登委託/).check();
  await button("上架").click();
  await button("下架").waitFor();
  await page.getByText(/房仲標記 · 已售/).waitFor({ state: "hidden" });
  console.log("PASS referral, inquiry, owner closure and reauthorization");
  await button("下架").click();
  await button("管理照片").waitFor();
  assert.equal(await page.getByText("分享物件與 QR 海報", { exact: true }).count(), 0);
  assert.equal((await fetch(endpoint + "/" + rows[0].id + "/main")).status, 404);
  console.log("PASS unlisted no longer accessible");
  await button("管理照片").click();
  page.on("dialog", (d) => d.accept());
  await button("刪除").last().click();
  await page.getByText("物件照片（2/30）").waitFor();
  assert.equal((await inventory(a)).length, 2);
  console.log("PASS deletion");
  await page.getByLabel("使用相機拍照").setInputFiles("fixture.jpg");
  await page.getByText(/未能確認，已停止/).waitFor();
  assert.equal((await inventory(a)).length, 2);
  console.log("PASS injected thumbnail failure releases reservation");
  await input.setInputFiles(Array(29).fill("fixture.png"));
  await page.getByText(/尚可加入 28 張/).waitFor();
  await input.setInputFiles({
    name: "fake.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("invalid"),
  });
  await page.getByText(/第 1 張無法處理/).waitFor();
  console.log("PASS quota and invalid file");
  await page.locator("input[capture]:enabled").waitFor();
  await page.getByLabel("使用相機拍照").setInputFiles("large.jpg");
  await page.getByText("物件照片（3/30）").waitFor();
  console.log("PASS camera input with synthetic 4032x3024 JPEG");
  await page.locator("input[multiple]:enabled").waitFor();
  await input.setInputFiles(Array(27).fill("fixture.jpg"));
  await page.getByText("物件照片（30/30）").waitFor({ timeout: 100000 });
  assert.ok(await input.isDisabled());
  assert.ok(await page.getByLabel("使用相機拍照").isDisabled());
  const full = await inventory(a);
  assert.equal(full.length, 30);
  assert.equal(new Set(full.map((r) => r.position)).size, 30);
  assert.ok(full.every((r) => r.ready));
  console.log("PASS 30 ready pairs and both inputs disabled");
  for (const headers of [a, b]) {
    const direct = await fetch(api + "/rest/v1/rpc/listing_photo_service_v1", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ _owner: agent, _listing: id, _mime: "image/jpeg", _finish: null }),
    });
    assert.equal(direct.status, 403);
    const failed = await fetch(api + "/storage/v1/object/listing-photos/" + id + "/invalid.jpg", {
      method: "POST",
      headers: { ...headers, "Content-Type": "image/jpeg" },
      body: await (await import("node:fs/promises")).readFile("fixture.jpg"),
    });
    assert.ok(!failed.ok);
  }
  console.log("PASS both agents blocked from service RPC and direct bucket upload");
  const removed = [full[0].id, full[29].id];
  await page.getByLabel("選取第 1 張", { exact: true }).check();
  await page.getByLabel("選取第 30 張", { exact: true }).check();
  await button("刪除所選（2）").click();
  await page.getByText("已刪除 2 張照片", { exact: true }).waitFor();
  await page.getByText("物件照片（28/30）").waitFor();
  assert.deepEqual(
    (await inventory(a)).map((r) => r.id),
    full.filter((r) => !removed.includes(r.id)).map((r) => r.id),
  );
  assert.deepEqual(await inventory(b), []);
  await page.locator("input[multiple]:enabled").waitFor({ timeout: 10000 });
  assert.ok(await input.isEnabled());
  console.log("PASS bulk removal of cover and last photo, retained order and restored quota");
  await button("關閉照片管理").click();
  await button("新增物件").click();
  await button("下一步 · 填寫物件資料").click();
  await page.getByLabel("交易類型").selectOption("rent");
  await page.getByLabel("物件標題").fill("CI rental");
  await page.getByLabel("公開路段（勿填門牌）").fill("合成路");
  await page.getByLabel("行政區").selectOption("西屯區");
  await page.getByLabel("完整地址（非公開）").fill("Synthetic private address");
  await page.getByLabel("月租（元）").fill("22000");
  await page.locator("input[name=area_ping]").fill("20");
  await button("預覽物件").click();
  await page.getByText(/22000 元\/月/).waitFor();
  await button("儲存物件").click();
  const rental = page.locator("article").filter({ hasText: "CI rental" });
  await rental.waitFor();
  await checkAd((await drafts()).find((row) => row.title === "CI rental").id);
  await rental.getByLabel(/我已取得本物件刊登委託/).check();
  await rental.getByRole("button", { name: "上架", exact: true }).click();
  await rental.getByRole("button", { name: "標記已租", exact: true }).click();
  await rental.getByRole("button", { name: "上架", exact: true }).waitFor();
  await rental.getByText("物件成效", { exact: true }).click();
  await rental.getByText(/房仲標記 · 已租/).waitFor();
  const rented = (await drafts()).find((r) => r.title === "CI rental");
  assert.equal(rented.price_twd, 22000);
  assert.equal(rented.status, "unlisted");
  console.log("PASS monthly rent, leased marker and atomic withdrawal");
  if (process.env.FOUNDER_STORAGE_TEST === "loopback-only") {
    assert.equal(await button("測試照片上傳").count(), 0);
    await login("founder&aal=aal1", "/account");
    await page.getByRole("navigation", { name: "會員中心快速導覽" }).waitFor();
    assert.equal(await button("測試照片上傳").count(), 0);
    const allowed = async (m) =>
      (
        await fetch(api + "/rest/v1/rpc/current_platform_founder", {
          method: "POST",
          headers: { ...(await auth(m)), "content-type": "application/json" },
          body: "{}",
        })
      ).json();
    assert.equal(await allowed("founder&aal=aal1"), false);
    assert.equal(await allowed("agent"), false);
    assert.equal(await allowed("founder"), true);
    await login("founder", "/account#founder-photo-check");
    await page.getByText("今日營運快照").click();
    await page.getByText("今日新增會員", { exact: true }).waitFor();
    await button("測試照片上傳").click();
    await page.getByText(/主圖和縮圖已寫入/).waitFor();
    await noOverflow();
    await button("測試照片上傳").click();
    await page.getByText(/請等 30 秒/).waitFor();
    console.log("PASS founder private storage round trip");
  }
} finally {
  await browser.close();
}
