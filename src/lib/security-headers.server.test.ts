import { describe, expect, it } from "vitest";
import { createCspNonce, noncePolicy, secureResponse } from "./security-headers.server";

describe("security response headers", () => {
  it("prevents framing, sniffing and referrer leakage", async () => {
    const response = secureResponse(
      new Response("page", { headers: { "content-type": "text/html" } }),
    );
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("page");
  });

  it("blocks inline event handlers while preserving baseline CSP", () => {
    const response = secureResponse(new Response("page"));
    const policy = response.headers.get("content-security-policy");
    expect(policy).toContain("script-src-attr 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("form-action 'self'");
  });

  it("creates unique nonces and restricts script execution", () => {
    const nonce = createCspNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{32}$/);
    expect(createCspNonce()).not.toBe(nonce);
    const policy = noncePolicy(nonce, "https://example.supabase.co");
    expect(policy).toContain("script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).toContain(
      "connect-src 'self' https://example.supabase.co wss://example.supabase.co",
    );
    expect(noncePolicy("invalid; *", "javascript:alert(1)")).toContain("script-src 'none'");
  });

  it("preserves the nonce policy and fails closed without it on production HTML", () => {
    const policy = noncePolicy(createCspNonce());
    const response = secureResponse(
      new Response("page", {
        headers: { "content-type": "text/html", "Content-Security-Policy": policy },
      }),
      true,
    );
    expect(response.headers.get("content-security-policy")).toContain(policy);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const missing = secureResponse(
      new Response("page", { headers: { "content-type": "text/html" } }),
      true,
    );
    expect(missing.headers.get("content-security-policy")).toContain("script-src 'none'");
  });

  it("preserves successful photo cache and content type", () => {
    const response = secureResponse(
      new Response("photo", {
        headers: { "content-type": "image/webp", "cache-control": "public, max-age=60" },
      }),
    );
    expect(response.headers.get("cache-control")).toBe("public, max-age=60");
    expect(response.headers.get("content-type")).toBe("image/webp");
  });

  it("does not cache errors or cookie-bearing responses", () => {
    for (const original of [
      new Response(null, { status: 403 }),
      new Response(null, { headers: { "set-cookie": "test=1; HttpOnly" } }),
    ]) {
      const response = secureResponse(original);
      expect(response.status).toBe(original.status);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("set-cookie")).toBe(original.headers.get("set-cookie"));
    }
  });

  it("preserves redirect location and empty response body", () => {
    const response = secureResponse(Response.redirect("https://arelvoni.onrender.com/", 302));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://arelvoni.onrender.com/");
    expect(response.body).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("prevents caching authentication redirects without HTML or cookies", () => {
    for (const status of [301, 302, 303, 307, 308]) {
      const response = secureResponse(
        new Response(null, { status, headers: { location: "/login" } }),
      );
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("location")).toBe("/login");
    }
  });
});
