import { chromium } from "playwright-core";
// Isolated fixture only. The app icon exercises image gestures without using any listing photo.
// Run against the local isolated fixture server with playwright-core and Chromium.
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
});
try {
  for (const width of [390, 375, 430, 768, 1440]) {
    const p = await b.newPage({
      viewport: { width, height: 844 },
      hasTouch: true,
      isMobile: width < 768,
    });
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.hostname !== "127.0.0.1") return r.abort();
      if (u.pathname.startsWith("/api/listing-photos/")) {
        if (/\/(thumb|main)$/.test(u.pathname))
          return r.fulfill({ path: "public/app-180.png", contentType: "image/png" });
        return r.fulfill({
          json: {
            ids: ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002"],
          },
        });
      }
      return r.continue();
    });
    for (const [name, path] of [
      ["list", "buy"],
      ["property", "property/12345678-1234-4234-8234-000000000001"],
    ]) {
      await p.goto("http://127.0.0.1:5173/" + path, { waitUntil: "networkidle" });
      await p.getByText("CI 合成出售物件 01", { exact: true }).first().waitFor();
      p.setDefaultTimeout(9000);
      if (name === "list") {
        const album = p.locator("article").first().locator('[aria-label$="相簿"]');
        await album.evaluate((el) => (el.scrollLeft = el.clientWidth));
        await p.locator("article").first().getByText("2 / 2", { exact: true }).waitFor();
      } else {
        await p.getByRole("button", { name: "全螢幕", exact: true }).click();
        const picture = p.getByRole("dialog").locator("img").first();
        await picture.dblclick();
        await p.waitForFunction(
          () => document.querySelector("[role=dialog] img")?.style.width === "200%",
        );
        await p.getByRole("button", { name: "關閉全螢幕" }).click();
        await p.getByRole("dialog").waitFor({ state: "hidden" });
      }
      console.log("PASS", name, width);
    }
    await p.close();
  }
} finally {
  await b.close();
}
