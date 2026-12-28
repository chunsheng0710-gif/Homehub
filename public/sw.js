// ARELVONI 5.1.0. No runtime caches or storage of request/response data.
// Only public navigation failures receive the embedded, account-independent fallback.
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  if (event.data === "ACTIVATE_UPDATE" && event.origin === self.location.origin)
    event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate" || req.headers.has("Authorization")) return;
  const url = new URL(req.url);
  if (
    url.origin !== self.location.origin ||
    !/^\/(?:buy|rent|property\/[a-f0-9-]{36})?$/.test(url.pathname)
  )
    return;
  const views = url.searchParams.getAll("view");
  if (
    views.length &&
    (url.pathname !== "/" || views.length !== 1 || !["market", "loan"].includes(views[0]))
  )
    return;
  if (
    Array.from(url.searchParams.keys()).some(
      (k) =>
        ![
          "city",
          "view",
          "district",
          "q",
          "type",
          "sort",
          "page",
          "beds",
          "minArea",
          "maxArea",
          "minPrice",
          "maxPrice",
        ].includes(k),
    )
  )
    return;
  event.respondWith(
    fetch(req).catch(
      () =>
        new Response(
          '<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>寓序里｜連線中斷</title><style>body{background:#0b1b32;color:white;font:17px/1.7 system-ui;display:grid;place-items:center;min-height:93svh;margin:0}main{max-width:24rem;padding:2rem}b,a{color:#84d7ff}a{display:inline-block;padding:1rem 1rem 1rem 0}</style><main><b>ARELVONI　寓序里</b><h1>暫時無法連線</h1><p>為了顯示最新的房源狀態，請恢復網路後再試一次。</p><a href="">重新載入</a><a href="/">回首頁</a></main></html>',
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
              "Referrer-Policy": "no-referrer",
              "X-Content-Type-Options": "nosniff",
              "Content-Security-Policy":
                "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
            },
          },
        ),
    ),
  );
});
