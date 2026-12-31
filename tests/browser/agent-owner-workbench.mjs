import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const localChromium = process.env.LOCAL_CHROMIUM_EXECUTABLE;
for (const engine of localChromium ? [chromium] : [chromium, webkit]) {
  const browser = await engine.launch({
    headless: true,
    ...(localChromium ? { executablePath: localChromium } : {}),
  });
  try {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        acceptDownloads: true,
      });
      // Never contact hosted services, including third-party analytics.
      await page.route("**/*", (route) =>
        route.request().url().startsWith("http://127.0.0.1:5188/")
          ? route.continue()
          : route.abort(),
      );
      await page.goto("http://127.0.0.1:5188/tests/browser/workbench-fixture/", {
        waitUntil: "networkidle",
      });
      await page.getByRole("heading", { name: "屋主準備中心" }).waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        `overflow at ${width}`,
      );
      await page.getByLabel("縣市", { exact: true }).selectOption("高雄市");
      await page.getByLabel("行政區", { exact: true }).selectOption("路竹區");
      await page.getByLabel("面積（坪）").fill("32.5");
      await page.getByLabel("核對建物面積、格局、車位及實際用途").check();
      const draftDownload = page.waitForEvent("download");
      await page.getByRole("button", { name: "下載草稿" }).click();
      const draft = JSON.parse(await readFile(await (await draftDownload).path(), "utf8"));
      assert.equal(draft.city, "高雄市");
      assert.equal(draft.district, "路竹區");
      assert.equal(draft.sizePing, "32.5");
      assert.deepEqual(draft.completed, ["area"]);
      await page.getByRole("button", { name: "準備出租" }).click();
      await page.getByLabel("期望月租（新台幣元）").fill("20000");
      await page.getByRole("button", { name: "準備出售" }).click();
      assert.equal(await page.getByLabel("期望售價（新台幣元）").inputValue(), "");
      const fileInput = page.getByLabel("載入本機草稿檔案");
      await fileInput.setInputFiles({
        name: "invalid.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ ...draft, exactAddress: "private" })),
      });
      await page.getByText("無法讀取此檔案", { exact: false }).waitFor();
      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: "撤回本頁草稿" }).click();
      assert.equal(await page.getByLabel("縣市", { exact: true }).inputValue(), "");
      const calendar = page.getByRole("region", { name: "看房工作行程" });
      assert.equal(await calendar.getByRole("button", { name: "下載行事曆" }).count(), 1);
      const eventDownload = page.waitForEvent("download");
      await calendar.getByRole("button", { name: "下載行事曆" }).click();
      const ics = await readFile(await (await eventDownload).path(), "utf8");
      assert.match(ics, /DTSTART:20270101T010000Z/);
      assert.doesNotMatch(ics, /LOCATION|ATTENDEE|private/);
      await calendar.getByRole("button", { name: "日", exact: true }).click();
      assert.equal(await calendar.getByRole("button", { name: "下載行事曆" }).count(), 0);
      await calendar.getByRole("button", { name: "月", exact: true }).click();
      assert.equal(await calendar.getByRole("button", { name: "下載行事曆" }).count(), 0);
      console.log(`${engine.name()} ${width}px passed`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
