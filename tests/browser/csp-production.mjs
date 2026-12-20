import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:5174";
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await context.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return [base, "http://127.0.0.1:54321"].includes(origin) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.cspScriptViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      if (event.effectiveDirective.startsWith("script-src")) {
        const resource = (value) => {
          if (!value || ["inline", "eval", "wasm-eval"].includes(value)) return value;
          try {
            const url = new URL(value);
            return url.origin === location.origin ? url.pathname : url.origin;
          } catch {
            return "other";
          }
        };
        window.cspScriptViolations.push({
          directive: event.effectiveDirective,
          blocked: resource(event.blockedURI),
          source: resource(event.sourceFile),
          line: event.lineNumber,
          column: event.columnNumber,
        });
      }
    });
  });
  async function checkDocument(path) {
    const response = await page.goto(base + path);
    assert.equal(response.status(), 200);
    const policy = response.headers()["content-security-policy"];
    const nonce = /'nonce-([A-Za-z0-9+/]{32})'/.exec(policy)?.[1];
    assert.ok(nonce, "missing nonce policy");
    assert.match(policy, /script-src[^;]+strict-dynamic/);
    assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline|script-src[^;]*unsafe-eval/);
    assert.equal(response.headers()["cache-control"], "private, no-store");
    const initialViolations = await page.evaluate(() => window.cspScriptViolations);
    assert.deepEqual(initialViolations, [], "script violations during initial load of " + path);
    // Hydration may remove the streamed bootstrap scripts from the live DOM.
    // Inspect the exact network response in an inert document, never execute its scripts.
    const scripts = await page.evaluate(
      (html) => {
        const document = new DOMParser().parseFromString(html, "text/html");
        return Array.from(document.querySelectorAll("script"))
          .filter((script) =>
            ["", "module", "text/javascript", "application/javascript", "importmap"].includes(
              script.type.trim().toLowerCase(),
            ),
          )
          .map((script) => ({
            external: script.hasAttribute("src"),
            nonce: script.nonce || script.getAttribute("nonce"),
          }));
      },
      await response.text(),
    );
    const inline = scripts.filter((script) => !script.external);
    assert.ok(inline.length > 0, "missing inline SSR scripts in network response");
    assert.ok(
      scripts.every((script) => script.nonce === nonce),
      "SSR script nonce mismatch in network response",
    );
    assert.equal(
      await page.locator('meta[property="csp-nonce"]').getAttribute("content"),
      nonce,
      "client nonce metadata mismatch",
    );
    assert.equal(
      await page.evaluate(() => globalThis.__zod_globalConfig?.jitless),
      true,
      "Zod must disable dynamic compilation before application initialization",
    );
    console.log("PASS: network SSR script nonce matches CSP for " + path);
    return nonce;
  }
  // Exercise the actual built HTTP server, not a mock guard or direct unit call.
  const oversize = await fetch(base + "/login", {
    method: "POST",
    headers: { "content-type": "multipart/form-data; boundary=ci" },
    body: Buffer.alloc(17 * 1024 * 1024 + 1),
  });
  assert.equal(oversize.status, 413);
  assert.equal(oversize.headers.get("cache-control"), "private, no-store");
  console.log("PASS: production HTTP multipart envelope rejects over 17MiB before parsing");
  const first = await checkDocument("/");
  await page.getByRole("link", { name: "登入或註冊" }).click();
  await page.waitForURL("**/login");
  assert.deepEqual(await page.evaluate(() => window.cspScriptViolations), [], "login navigation");
  await page.getByRole("button", { name: "免費註冊", exact: true }).click();
  await page.getByRole("heading", { name: "建立會員帳號" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.cspScriptViolations), [], "registration");
  const second = await checkDocument("/login");
  assert.notEqual(first, second);
  await page.getByRole("button", { name: "忘記密碼？" }).click();
  await page.getByRole("heading", { name: "重設密碼" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.cspScriptViolations), []);
  await checkDocument("/buy");
  await page.getByText("CI 合成出售物件 01", { exact: true }).waitFor();
  await page.getByRole("button", { name: "篩選", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  assert.deepEqual(await page.evaluate(() => window.cspScriptViolations), []);
  // A DevTools evaluation is privileged and may bypass page CSP. Deliver the
  // untrusted script as parser-inserted HTML with the real server policy intact.
  const probeUrl = base + "/login?csp-negative-control=1";
  const probe = '<script id="csp-negative-probe">window.cspInjected = true;</script>';
  await page.route(probeUrl, async (route) => {
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    const headers = response.headers();
    assert.match(headers["content-security-policy"], /'nonce-[A-Za-z0-9+/]{32}'/);
    assert.match(headers["content-security-policy"], /script-src[^;]+strict-dynamic/);
    const html = await response.text();
    assert.ok(html.includes("</head>"), "Missing HTML head for negative control");
    delete headers["content-length"];
    delete headers["content-encoding"];
    await route.fulfill({
      response,
      headers,
      body: html.replace("</head>", probe + "</head>"),
    });
  });
  const probeResponse = await page.goto(probeUrl);
  assert.equal(probeResponse.status(), 200);
  assert.ok((await probeResponse.text()).includes(probe), "Probe not delivered to browser");
  await page.getByRole("heading", { name: "歡迎回來" }).waitFor();
  // Playwright 1.51 waitForFunction itself evaluates strings in the page.
  // Poll from Node instead, without weakening the page's enforced CSP.
  let violations = [];
  for (let attempt = 0; attempt < 100; attempt++) {
    violations = await page.evaluate(() => window.cspScriptViolations);
    if (violations.length > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(
    violations.some(
      (violation) =>
        ["script-src", "script-src-elem"].includes(violation.directive) &&
        violation.blocked === "inline",
    ),
    "Expected a CSP violation for the deliberately injected inline script",
  );
  assert.ok(
    violations.every(
      (violation) =>
        ["script-src", "script-src-elem"].includes(violation.directive) &&
        violation.blocked === "inline",
    ),
    "Unexpected script violation during the negative control",
  );
  assert.equal(await page.evaluate(() => window.cspInjected), undefined);
  console.log(
    "PASS: production SSR nonce, fresh nonce, mobile hydration, search and blocked untrusted inline script",
  );
} finally {
  await browser.close();
}
