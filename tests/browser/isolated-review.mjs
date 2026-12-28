import { chromium } from "playwright-core";
import fs from "node:fs";
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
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
      if (u.pathname.startsWith("/api/listing-photos/")) return r.fulfill({ json: { ids: [] } });
      return r.continue();
    });
    for (const [name, path] of [
      ["list", "buy"],
      ["property", "property/12345678-1234-4234-8234-000000000001"],
    ]) {
      await p.goto("http://127.0.0.1:5173/" + path, { waitUntil: "networkidle" });
      await p.getByText("CI 合成出售物件 01", { exact: true }).first().waitFor();
      for (const mode of ["light", "dark"]) {
        await p.emulateMedia({ colorScheme: mode });
        await p.waitForTimeout(350);
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth))
          throw Error("Overflow " + width + " " + name);
        await p.screenshot({
          path: out + "/" + name + "-" + width + "-" + mode + ".jpg",
          quality: 88,
          fullPage: true,
        });
        console.log("isolated mock", width, name, mode);
      }
    }
    await p.close();
  }
} finally {
  await b.close();
}
