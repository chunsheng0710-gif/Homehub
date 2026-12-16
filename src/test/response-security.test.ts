import { describe, expect, it } from "vitest";
import { secureResponse } from "@/lib/response-security";

const origin = "https://homehub.example.test";
const asset = "/assets/index-AbCd1234.js";
const response = (type = "application/json") =>
  new Response("test", {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=3600",
      "CDN-Cache-Control": "public",
      "Surrogate-Control": "max-age=3600",
    },
  });

describe("response security", () => {
  it("prevents shared caching for private and public dynamic data", async () => {
    for (const path of ["/account", "/property/example", "/_serverFn/example", "/auth"]) {
      const result = secureResponse(new Request(origin + path), response());
      expect(result.headers.get("Cache-Control")).toBe("private, no-store, max-age=0");
      expect(result.headers.has("CDN-Cache-Control")).toBe(false);
      expect(result.headers.has("Surrogate-Control")).toBe(false);
      expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(result.headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(await result.text()).toBe("test");
    }
  });

  it("preserves cache policy for anonymous fingerprinted assets", () => {
    const result = secureResponse(new Request(origin + asset), response("text/javascript"));
    expect(result.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  it("never caches authenticated assets, mutations or cookie-bearing responses", () => {
    const requests = [
      new Request(origin + asset, { headers: { authorization: "Bearer test" } }),
      new Request(origin + asset, { headers: { cookie: "session=test" } }),
      new Request(origin + asset, { method: "POST" }),
    ];
    for (const request of requests) {
      const result = secureResponse(request, response("text/javascript"));
      expect(result.headers.get("Cache-Control")).toContain("no-store");
    }
    const cookie = response("text/javascript");
    cookie.headers.set("Set-Cookie", "session=test; Secure; HttpOnly");
    const result = secureResponse(new Request(origin + asset), cookie);
    expect(result.headers.get("Cache-Control")).toContain("no-store");
    expect(result.headers.get("Set-Cookie")).toBe("session=test; Secure; HttpOnly");
  });

  it("preserves redirects and errors without caching them", () => {
    const redirect = secureResponse(
      new Request(origin + "/auth"),
      Response.redirect(origin + "/account", 303),
    );
    expect(redirect.status).toBe(303);
    expect(redirect.headers.get("Location")).toBe(origin + "/account");
    expect(redirect.headers.get("Cache-Control")).toContain("no-store");
    const error = secureResponse(new Request(origin + asset), new Response(null, { status: 500 }));
    expect(error.status).toBe(500);
    expect(error.headers.get("Cache-Control")).toContain("no-store");
  });

  it("does not cache HTML fallbacks served under asset-like paths", () => {
    const result = secureResponse(new Request(origin + asset), response("text/html"));
    expect(result.headers.get("Cache-Control")).toContain("no-store");
  });
});
