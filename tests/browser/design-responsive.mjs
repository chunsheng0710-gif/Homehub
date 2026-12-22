import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const base = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:54321";
const id = "12345678-1234-4234-8234-000000000001";
const out = "/tmp/av3-shots";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const control = async (path) => assert.equal((await fetch(api + path, { method: "POST" })).status, 200);
try {
  await control("/__test/reset");
  await control("/__test/member-reset");
  await control("/__test/listing-fixture");
  for (const width of [320, 390, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: width < 768, hasTouch: width < 768, deviceScaleFactor: 1, serviceWorkers: "block" });
    await context.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === base || origin === api ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const visible = (locator) => locator.waitFor({ state: "visible", timeout: 45000 });
    async function check(key, locator) {
      await visible(locator);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const metrics = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, header: document.querySelector("header")?.getBoundingClientRect().height }));
      console.log("AV_LAYOUT", key, width, JSON.stringify(metrics));
      assert.equal(metrics.width, width);
      assert.ok(metrics.scrollWidth <= width, key + " horizontal overflow at " + width);
      assert.deepEqual(errors, [], key + " page errors");
      const name = key + "-" + width;
      if (width === 390) {
        await locator.scrollIntoViewIfNeeded();
        const shot = await page.screenshot({path: out + "/" + name + ".jpg", type:"jpeg", quality: 35, animations: "disabled"});
        const encoded = shot.toString("base64");
        for (let i=0;i<encoded.length;i+=6000) console.log("AVSHOT", name, i/6000, encoded.slice(i,i+6000));
      }
      console.log("PASS: visual layout", key, width);
    }
    for (const [key,path,heading] of [
      ["home","/","找到你在台灣的"],
      ["buy","/buy","買屋"],
      ["rent","/rent","租屋"],
      ["detail","/property/"+id,"CI 合成出售物件 01"],
      ["login","/login","歡迎回來"],
      ["reset","/reset-password","設定新密碼"],
      ["agent-public","/agent","房仲物件管理"]
    ]) {
      console.log("AV_START", key, width);
      await page.goto(base + path, { timeout: 30000 });
      await visible(page.locator("header").getByRole("link",{name:"登入或註冊"}));
      if (key==="reset") await visible(page.getByRole("alert").filter({hasText:"這個重設連結無效或已過期"}));
      if (key==="buy") await visible(page.getByText("CI 合成出售物件 01",{exact:true}));
      if (key==="rent") await visible(page.getByText("CI 合成出租物件",{exact:true}));
      await check(key,page.getByRole("heading",{name:heading,exact:key!=="home"}).first());
    }
    async function login(member, path, aal="aal2") {
      const session = await (await fetch(api+"/__test/session?member="+member+"&aal="+aal)).json();
      await page.goto(base+"/buy");
      await page.evaluate(s=>localStorage.setItem("sb-127-auth-token",JSON.stringify(s)),session);
      await page.goto(base+path);
    }
    await login("a","/account","aal1");
    await check("member",page.getByRole("navigation",{name:"會員中心快速導覽"}));
    await login("agent","/agent");
    await check("agent",page.getByRole("navigation",{name:"房仲工作台快速導覽"}));
    await page.getByRole("button",{name:"開啟 Agent Pro",exact:true}).click();
    await check("agent-pro",page.getByRole("heading",{name:"個人網站與數位名片"}));
    await login("founder","/account");
    const nav=page.getByRole("navigation",{name:"創辦人快速導覽"});
    await check("founder",nav);
    await check("founder-metrics",page.getByRole("region",{name:"營運統計"}));
    await page.getByRole("button",{name:"開啟房仲審核",exact:true}).click();
    await check("founder-review",page.getByRole("heading",{name:"創辦人｜房仲審核後台"}));
    await context.close();
  }
} finally { await browser.close(); }
