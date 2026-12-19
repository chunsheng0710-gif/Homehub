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
      const { preparePhoto, isCleanJpeg, sourceDimensions } = await import(
        "/src/lib/listing-photo.ts"
      );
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
} finally {
  await browser.close();
}
