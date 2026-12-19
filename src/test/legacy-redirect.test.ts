import { describe, expect, it } from "vitest";
import { legacyRedirect } from "@/lib/legacy-redirect.server";
import { secureResponse } from "@/lib/security-headers.server";

const old = "https://homehub-tw.onrender.com";
const canonical = "https://arelvoni.onrender.com";

describe("legacy Beta redirect", () => {
  it("leaves the primary deployment untouched when disabled", () => {
    expect(legacyRedirect(new Request(canonical + "/buy"), false)).toBeUndefined();
  });

  it.each([
    "/",
    "/buy",
    "/rent",
    "/agent",
    "/login",
    "/property/12345678-1234-4234-8234-000000000001",
  ])("preserves only public path %s, strips all query and fragment data", (path) => {
    const response = legacyRedirect(new Request(old + path + "?code=synthetic#secret"), true);
    expect(response?.status).toBe(302);
    expect(response?.headers.get("Location")).toBe(canonical + path + "#");
  });

  it.each(["/auth", "/reset-password", "/admin", "/api/listing-photos/test", "//example.invalid"])(
    "sends nonpublic path %s to the homepage",
    (path) => {
      const response = legacyRedirect(
        new Request(old + path + "?next=https://example.invalid"),
        true,
      );
      expect(response?.headers.get("Location")).toBe(canonical + "/#");
    },
  );

  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])("does not redirect %s", (method) => {
    const response = legacyRedirect(new Request(old + "/buy", { method }), true);
    expect(response?.status).toBe(405);
    expect(response?.headers.get("Location")).toBeNull();
    expect(response?.headers.get("Allow")).toBe("GET, HEAD");
  });

  it("protects HEAD redirect from caching and referrer leakage", () => {
    const response = legacyRedirect(
      new Request(old + "/login?code=synthetic", { method: "HEAD" }),
      true,
    );
    if (!response) throw new Error("Expected redirect");
    const secured = secureResponse(response);
    expect(secured.headers.get("Location")).toBe(canonical + "/login#");
    expect(secured.headers.get("Cache-Control")).toBe("private, no-store");
    expect(secured.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(secured.headers.get("X-Frame-Options")).toBe("DENY");
  });
});
