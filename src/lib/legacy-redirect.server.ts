const destination = "https://arelvoni.onrender.com";

export function legacyRedirect(request: Request, enabled: boolean): Response | undefined {
  if (!enabled) return undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" },
    });
  }
  const path = new URL(request.url).pathname;
  const publicPath = /^(?:\/|\/buy|\/rent|\/agent|\/login|\/property\/[0-9a-f-]{36})$/i.test(path);
  // Do not forward old authentication codes, query parameters or URL fragments.
  return new Response(null, {
    status: 302,
    headers: {
      Location: destination + (publicPath ? path : "/") + "#",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
