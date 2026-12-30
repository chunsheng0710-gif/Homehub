import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";

const base = "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  // All application API requests are denied: this test prepares images locally only.
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === base && route.request().method() === "GET"
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  // Intercept only a synthetic test document. Import the real Vite module below.
  await page.route(base + "/__photo_test__", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><input type="file" id="photo">',
    }),
  );
  await page.goto(base + "/__photo_test__");
  assert.equal(await page.evaluate(() => window.innerWidth), 390);
  const input = page.locator("#photo");
  const prepare = () =>
    page.evaluate(async () => {
      const { preparePhoto, isCleanJpeg, sourceDimensions } =
        await import("/src/lib/listing-photo.ts");
      try {
        const file = document.querySelector("#photo").files[0];
        const blob = await preparePhoto(file);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return {
          type: blob.type,
          size: blob.size,
          clean: isCleanJpeg(bytes),
          dimensions: sourceDimensions(bytes),
        };
      } catch (error) {
        return { error: String(error) };
      }
    });
  for (const name of ["gps.jpg", "gps.webp"]) {
    await input.setInputFiles(resolve("tests/generated-photos", name));
    const result = await prepare();
    assert.equal(result.error, undefined);
    assert.equal(result.type, "image/jpeg");
    assert.equal(result.clean, true);
    assert.ok(result.size > 0 && result.size <= 3 * 1024 * 1024);
    assert.deepEqual(result.dimensions, [2560, 1440]);
    console.log("PASS: 390px browser real " + name + " to clean JPEG; metadata removed");
  }
  await input.setInputFiles(resolve("tests/generated-photos/gps.heic"));
  assert.match((await prepare()).error, /HEIC/);
  console.log("PASS: HEIC browser upload remains blocked pending release acceptance");
  await input.setInputFiles({
    name: "fake.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("not a JPEG image"),
  });
  assert.match((await prepare()).error, /圖片格式不符/);
  console.log("PASS: disguised JPEG blocked before decoding; no production writes");

  // Real application and server-function transport, using only the loopback mock.
  const api = "http://127.0.0.1:54321";
  const listingId = "85000000-0000-4000-8000-000000000999";
  await context.unroute("**/*");
  await context.route("**/*", (route) =>
    [base, api].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  );
  assert.equal((await fetch(api + "/__test/member-reset", { method: "POST" })).status, 200);
  assert.equal((await fetch(api + "/__test/heif-fixture", { method: "POST" })).status, 200);
  async function login(member) {
    const session = await (await fetch(api + "/__test/session?member=" + member)).json();
    await page.goto(base + "/buy");
    await page.evaluate(
      (s) => localStorage.setItem("sb-127-auth-token", JSON.stringify(s)),
      session,
    );
    await page.goto(base + "/agent");
    // Wait for actual authenticated application data, not just document navigation.
    if (member === "agent") {
      await page.getByRole("heading", { name: "CI HEIF draft" }).waitFor({ timeout: 45000 });
    } else {
      await page.getByText("目前沒有符合條件的物件。", { exact: true }).waitFor({ timeout: 45000 });
    }
    const actualOwner = await page.evaluate(async () => {
      const { supabase } = await import("/src/integrations/supabase/client.ts");
      const { data } = await supabase.auth.getSession();
      return data.session?.user.id;
    });
    assert.equal(actualOwner, session.user.id, "client session must match fixture account");
    return session.user.id;
  }
  try {
    const owner = await login("agent");
    await page.getByRole("heading", { name: "CI HEIF draft" }).waitFor({ timeout: 45000 });
    const upload = page.getByRole("button", { name: "上傳照片", exact: true });
    assert.ok(await upload.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight));
    await upload.click();
    await page.getByRole("region", { name: "選擇上傳物件" }).getByText("CI HEIF draft").waitFor();
    await page.getByRole("button", { name: "取消選擇", exact: true }).click();
    const direct = page.getByRole("button", { name: "上傳照片及管理照片", exact: true });
    assert.match(await direct.innerText(), /上傳照片/);
    await direct.click();
    const locked = page.getByLabel("從相簿選取");
    await locked.waitFor({ timeout: 45000 });
    assert.ok(await locked.isDisabled());
    assert.equal(await locked.getAttribute("accept"), "image/jpeg,image/png,image/webp");
    assert.ok(await locked.evaluate((el) => el.multiple));
    const camera = page.getByLabel("使用相機拍照");
    assert.ok(await camera.isDisabled());
    assert.equal(await camera.getAttribute("capture"), "environment");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log(
      "PASS: real 390px agent photo picker and camera remain locked without service authorization",
    );

    async function directConversion(expectedOwner) {
      await page.evaluate(() => {
        const picker = document.createElement("input");
        picker.type = "file";
        picker.id = "heif-transport-probe";
        document.body.append(picker);
      });
      const probe = page.locator("#heif-transport-probe");
      await probe.setInputFiles(resolve("tests/generated-photos/gps.heic"));
      return page.evaluate(
        async ({ expectedOwner, listingId }) => {
          const { convertListingHeif } = await import("/src/lib/listing-photo.functions.ts");
          const picker = document.querySelector("#heif-transport-probe");
          const data = new FormData();
          data.set("expectedOwner", expectedOwner);
          data.set("listingId", listingId);
          data.set("photo", picker.files[0], "source.heic");
          picker.remove();
          try {
            await convertListingHeif({ data });
            return { rejected: false };
          } catch (error) {
            return { rejected: true, message: String(error) };
          }
        },
        { expectedOwner, listingId },
      );
    }
    const other = await login("otherAgent");
    const checks = async () => (await (await fetch(api + "/__test/heif-checks")).json()).length;
    const before = await checks();
    const forged = await directConversion(owner);
    assert.equal(forged.rejected, true);
    assert.equal(await checks(), before, "forged owner must fail before the ownership RPC");
    const denied = await directConversion(other);
    assert.equal(denied.rejected, true);
    assert.equal(await checks(), before + 1, "other agent RPC missing: " + denied.message);
    await login("agent");
    const afterLogin = await checks();
    const lockedOwner = await directConversion(owner);
    assert.equal(lockedOwner.rejected, true);
    const audit = await (await fetch(api + "/__test/heif-checks")).json();
    assert.equal(audit.length, afterLogin + 1, "owner RPC missing: " + lockedOwner.message);
    assert.deepEqual(audit.at(-2), { id: other, allowed: false });
    assert.deepEqual(audit.at(-1), { id: owner, allowed: true });
    console.log(
      "PASS: real HEIF server function rejects forged owner, other agent and locked owner",
    );
  } finally {
    await fetch(api + "/__test/member-reset", { method: "POST" });
  }
} finally {
  await browser.close();
}
