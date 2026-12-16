// Apply at the server boundary, including error responses.
export function secureResponse(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");

  // Only fingerprinted static assets are eligible for the original cache policy.
  // All dynamic content, redirects and authenticated requests must bypass shared caches.
  const path = new URL(request.url).pathname;
  const contentType = headers.get("content-type") ?? "";
  const staticAsset =
    /^\/assets\/[A-Za-z0-9_./-]+-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|png|webp|svg|jpg|jpeg)$/.test(
      path,
    ) &&
    !contentType.includes("text/html") &&
    !contentType.includes("json");
  const cacheable =
    (request.method === "GET" || request.method === "HEAD") &&
    response.status === 200 &&
    staticAsset &&
    !request.headers.has("authorization") &&
    !request.headers.has("cookie") &&
    !headers.has("set-cookie");

  if (!cacheable) {
    headers.set("Cache-Control", "private, no-store, max-age=0");
    headers.set("Pragma", "no-cache");
    headers.delete("Expires");
    headers.delete("CDN-Cache-Control");
    headers.delete("Cloudflare-CDN-Cache-Control");
    headers.delete("Surrogate-Control");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
