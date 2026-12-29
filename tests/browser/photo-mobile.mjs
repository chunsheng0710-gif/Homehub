import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { chromium, webkit } from "playwright";

const origin = "http://127.0.0.1:5173";
const moduleSource = readFileSync("/tmp/homehub-photo-browser/photo-module.js");
const cases = [
  ["gps.jpg", "image/jpeg", [2560, 1440]],
  ["gps.jpg", "", [2560, 1440]],
  ["gps.jpg", "image/jpg", [2560, 1440]],
  ["gps.webp", "application/octet-stream", [2560, 1440]],
  ["mobile-alpha.png", "", [1280, 960]],
  ["gps.webp", "image/webp", [2560, 1440]],
  ["mobile-large.jpg", "image/jpeg", [2560, 1920]],
  ["mobile-oriented.jpg", "image/jpeg", [1920, 2560]],
  ["mobile-alpha.png", "image/png", [1280, 960]],
];

for (const [name, engine] of [
  ["WebKit", webkit],
  ["Chromium", chromium],
]) {
  const browser = await engine.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
      serviceWorkers: "block",
    });
    await context.route(/^https?:/, (route) => {
      const url = route.request().url();
      if (url === origin + "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Local photo acceptance</title>',
        });
      if (url === origin + "/photo-module.js")
        return route.fulfill({ contentType: "text/javascript", body: moduleSource });
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin + "/");
    assert.equal(await page.evaluate(() => innerWidth), 390);
    for (const [filename, mime, expected] of cases) {
      console.log("CHECK " + name + " " + filename);
      const bytes = readFileSync("tests/generated-photos/" + filename).toString("base64");
      const result = await page.evaluate(
        async ({ bytes, filename, mime }) => {
          const { preparePhoto, isCleanJpeg, sourceDimensions } = await import("/photo-module.js");
          const input = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
          let blob;
          try {
            blob = await preparePhoto(new File([input], filename, { type: mime }));
          } catch (error) {
            const image = await createImageBitmap(new File([input], filename, { type: mime }));
            const canvas = document.createElement("canvas");
            const scale = Math.min(1, 2560 / Math.max(image.width, image.height));
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
            image.close();
            const raw = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
            const b = new Uint8Array(await raw.arrayBuffer());
            const markers = [];
            let pos = 2;
            while (pos + 4 <= b.length && b[pos] === 255 && markers.length < 40) {
              const marker = b[pos + 1];
              const length = (b[pos + 2] << 8) | b[pos + 3];
              markers.push([marker, length]);
              if (marker === 218 || length < 2) break;
              pos += length + 2;
            }
            throw new Error(String(error) + " synthetic canvas markers " + JSON.stringify(markers));
          }
          const encoded = new Uint8Array(await blob.arrayBuffer());
          const bitmap = await createImageBitmap(blob);
          try {
            const canvas = document.createElement("canvas");
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(bitmap, 0, 0);
            return {
              clean: isCleanJpeg(encoded),
              dimensions: sourceDimensions(encoded),
              decoded: [bitmap.width, bitmap.height],
              corner: Array.from(ctx.getImageData(0, 0, 1, 1).data),
              size: encoded.length,
              mime: blob.type,
            };
          } finally {
            bitmap.close();
          }
        },
        { bytes, filename, mime },
      );
      assert.equal(result.clean, true, filename);
      assert.deepEqual(result.dimensions, expected, filename);
      assert.deepEqual(result.decoded, expected, filename);
      assert.equal(result.mime, "image/jpeg");
      assert(result.size > 0 && result.size <= 3 * 1024 * 1024);
      if (filename === "mobile-alpha.png") assert(result.corner.every((v) => v >= 245));
      console.log("PASS " + name + " 390px " + filename + " clean JPEG and correct geometry");
    }
    // A phone may encode unsupported JPEG markers. Only fresh pixels may be used.
    const rebuilt = await page.evaluate(async (encoded) => {
      const { preparePhoto, isCleanJpeg, sourceDimensions } = await import("/photo-module.js");
      const file = new File([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], "phone.png", {
        type: "image/png",
      });
      const original = HTMLCanvasElement.prototype.toBlob;
      const stages = [];
      try {
        HTMLCanvasElement.prototype.toBlob = function (cb, type, q) {
          original.call(
            this,
            (b) =>
              cb(
                new Blob([new Uint8Array([255, 216, 255, 238, 0, 6, 1, 2, 3, 4]), b.slice(2)], {
                  type,
                }),
              ),
            type,
            q,
          );
        };
        const blob = await preparePhoto(file, undefined, (s) => stages.push(s));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const decoded = await createImageBitmap(blob);
        const dimensions = [decoded.width, decoded.height];
        decoded.close();
        return { clean: isCleanJpeg(bytes), dimensions, header: sourceDimensions(bytes), stages };
      } finally {
        HTMLCanvasElement.prototype.toBlob = original;
      }
    }, readFileSync("tests/generated-photos/mobile-alpha.png").toString("base64"));
    assert.ok(rebuilt.clean && rebuilt.stages.includes("從畫布像素重新編碼 JPEG"));
    assert.deepEqual(rebuilt.dimensions, [1280, 960]);
    assert.deepEqual(rebuilt.header, rebuilt.dimensions);
    console.log("PASS " + name + " independent baseline pixel encoder");
    // Fail both preferred APIs, then verify the exact same JPEG gate on fallback.
    const fallback = await page.evaluate(async (encoded) => {
      const { preparePhoto, sourceDimensions, isCleanJpeg, normalizeCanvasJpeg } =
        await import("/photo-module.js");
      const original = window.createImageBitmap;
      const encode = HTMLCanvasElement.prototype.toBlob;
      const dataUrl = HTMLCanvasElement.prototype.toDataURL;
      const file = new File(
        [Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))],
        "mobile.png",
        { type: "image/png" },
      );
      try {
        window.createImageBitmap = async () => {
          throw new Error("unsupported");
        };
        HTMLCanvasElement.prototype.toBlob = (cb) => cb(null);
        const stages = [];
        const blob = await preparePhoto(file, undefined, (stage) => stages.push(stage));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const padded = Uint8Array.from([255, 216, 255, 255, 225, 0, 4, 1, 2, ...bytes.slice(2)]);
        const normalized = normalizeCanvasJpeg(padded);
        const trailing = new Uint8Array(bytes.length + 1);
        trailing.set(bytes);
        HTMLCanvasElement.prototype.toDataURL = () => "data:image/jpeg;base64,AAAA";
        let message = "";
        try {
          await preparePhoto(file);
        } catch (error) {
          message = error.message;
        }
        return {
          clean: isCleanJpeg(bytes),
          size: sourceDimensions(bytes),
          stages,
          stripped: normalized?.length === bytes.length && isCleanJpeg(normalized),
          rejected: normalizeCanvasJpeg(trailing) === null,
          message,
        };
      } finally {
        window.createImageBitmap = original;
        HTMLCanvasElement.prototype.toBlob = encode;
        HTMLCanvasElement.prototype.toDataURL = dataUrl;
      }
    }, readFileSync("tests/generated-photos/mobile-alpha.png").toString("base64"));
    assert.ok(fallback.clean && fallback.stripped && fallback.rejected);
    assert.deepEqual(fallback.size, [1280, 960]);
    assert.ok(fallback.stages.includes("使用相容模式解碼"));
    assert.ok(fallback.stages.includes("使用相容模式編碼 JPEG"));
    assert.match(fallback.message, /JPEG 安全檢查失敗/);
    console.log(
      "PASS " + name + " fallback decode + encode, padding cleanup and unsafe output rejection",
    );
    // Actual bounded Python decoder, reached only by this offline browser harness.
    await page.exposeFunction("decodeFixtureHeif", (input) => {
      const result = spawnSync(
        "/tmp/homehub-photo-venv/bin/python",
        ["-I", "scripts/photo-heic-decode.py", "2560", "JPEG", "82"],
        { input: Buffer.from(input), timeout: 20000, maxBuffer: 4 * 1024 * 1024 },
      );
      if (result.status !== 0) throw new Error("HEIF decoder rejected input");
      return Array.from(result.stdout);
    });
    const heifBytes = readFileSync("tests/generated-photos/gps.heic");
    await page.evaluate(() => {
      const picker = document.createElement("input");
      picker.type = "file";
      picker.id = "heif-picker";
      document.body.append(picker);
    });
    for (const mime of ["image/heic", "image/heif"]) {
      await page.locator("#heif-picker").setInputFiles({
        name: mime === "image/heic" ? "fixture.heic" : "fixture.heif",
        mimeType: mime,
        buffer: heifBytes,
      });
      const result = await page.evaluate(async () => {
        const { preparePhoto, isCleanJpeg, sourceDimensions } = await import("/photo-module.js");
        const source = document.querySelector("#heif-picker").files[0];
        const converted = await preparePhoto(source, async (blob) => {
          const output = await window.decodeFixtureHeif(
            Array.from(new Uint8Array(await blob.arrayBuffer())),
          );
          return new Blob([new Uint8Array(output)], { type: "image/jpeg" });
        });
        const bytes = new Uint8Array(await converted.arrayBuffer());
        const bitmap = await createImageBitmap(converted);
        const dimensions = [bitmap.width, bitmap.height];
        bitmap.close();
        return { clean: isCleanJpeg(bytes), dimensions, header: sourceDimensions(bytes) };
      });
      assert.deepEqual(result, { clean: true, dimensions: [2560, 1920], header: [2560, 1920] });
      console.log("PASS " + name + " 390px real HEIF decoder bridge " + mime);
    }
    const boundary = await page.evaluate(async () => {
      const { preparePhoto, safeSourceDimensions, ORIGINAL_PHOTO_BYTES } =
        await import("/photo-module.js");
      const native = window.createImageBitmap;
      let decoded = false;
      window.createImageBitmap = (...args) => {
        decoded = true;
        return native(...args);
      };
      try {
        const rejected = [];
        for (const file of [
          new File([], "empty.jpg", { type: "image/jpeg" }),
          new File([new Uint8Array([255, 216, 255])], "truncated.jpg", { type: "image/jpeg" }),
          new File([new Uint8Array(ORIGINAL_PHOTO_BYTES + 1)], "oversize.jpg", {
            type: "image/jpeg",
          }),
        ]) {
          try {
            await preparePhoto(file);
            rejected.push(false);
          } catch {
            rejected.push(true);
          }
        }
        return {
          rejected,
          decoded,
          limit: safeSourceDimensions([8000, 5000]),
          over: safeSourceDimensions([8001, 5000]),
          zero: safeSourceDimensions([0, 5000]),
        };
      } finally {
        window.createImageBitmap = native;
      }
    });
    assert.deepEqual(boundary, {
      rejected: [true, true, true],
      decoded: false,
      limit: true,
      over: false,
      zero: false,
    });
    console.log("PASS " + name + " empty, truncated, oversized and pixel boundary guards");
    for (const [filename, mime] of [
      ["mobile-huge-header.png", "image/png"],
      ["gps.jpg", "image/heic"],
      ["gps.jpg", "image/png"],
    ]) {
      const bytes = readFileSync("tests/generated-photos/" + filename).toString("base64");
      const rejected = await page.evaluate(
        async ({ bytes, filename, mime }) => {
          const { preparePhoto } = await import("/photo-module.js");
          const input = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
          const native = window.createImageBitmap;
          let invoked = false;
          window.createImageBitmap = (...args) => {
            invoked = true;
            return native(...args);
          };
          try {
            await preparePhoto(new File([input], filename, { type: mime }));
            return false;
          } catch {
            return !invoked;
          } finally {
            window.createImageBitmap = native;
          }
        },
        { bytes, filename, mime },
      );
      assert.equal(rejected, true, filename + " " + mime);
      console.log("PASS " + name + " rejects unsafe/unsupported input before decoding " + mime);
    }
  } finally {
    await browser.close();
  }
}
