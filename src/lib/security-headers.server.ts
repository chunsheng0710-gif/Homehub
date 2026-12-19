export function secureResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // Baseline enforced CSP; retain SSR hydration compatibility pending nonce rollout.
  headers.set(
    "Content-Security-Policy",
    "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src-attr 'none'",
  );
  headers.set("Strict-Transport-Security", "max-age=31536000");
  const type = headers.get("content-type") ?? "";
  if (
    type.includes("text/html") ||
    response.status >= 400 ||
    (response.status >= 300 && response.status < 400 && response.status !== 304) ||
    headers.has("set-cookie")
  ) {
    headers.set("Cache-Control", "private, no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
