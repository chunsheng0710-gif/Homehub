import { embedKey, mapFrame } from "./embed-map";
const BASE_POLICY =
  "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src-attr 'none'";

export function createCspNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
}

export function noncePolicy(nonce?: string, backendUrl?: string): string {
  const connect = ["'self'"];
  if (backendUrl) {
    try {
      const backend = new URL(backendUrl);
      if (
        backend.protocol === "https:" ||
        (backend.protocol === "http:" && backend.hostname === "127.0.0.1")
      ) {
        connect.push(backend.origin);
        if (backend.protocol === "https:") connect.push("wss://" + backend.host);
      }
    } catch {
      // Invalid configuration must not widen the policy.
    }
  }
  const script =
    nonce && /^[A-Za-z0-9+/]{32}$/.test(nonce)
      ? "'self' 'nonce-" + nonce + "' 'strict-dynamic'"
      : "'none'";
  return [
    BASE_POLICY,
    "default-src 'self'",
    "script-src " + script,
    // Existing React/Radix inline styles and the Google Fonts stylesheet require this.
    // No unsafe-inline or unsafe-eval is permitted for scripts.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src " + connect.join(" "),
    mapFrame(embedKey, "台灣", false, "")
      ? "frame-src https://www.google.com/maps/embed/v1/"
      : "frame-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join("; ");
}

export function secureResponse(response: Response, enforceNonce = false): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  const existingPolicy = headers.get("Content-Security-Policy");
  const html = (headers.get("content-type") ?? "").includes("text/html");
  // Keep framework-generated nonce policy; append baseline even for other responses.
  headers.set(
    "Content-Security-Policy",
    existingPolicy
      ? existingPolicy + ", " + BASE_POLICY
      : enforceNonce && html
        ? noncePolicy()
        : BASE_POLICY,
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
