import { describe, expect, it } from "vitest";
import { legacyRedirect } from "./legacy-redirect.server";

describe("legacy brand redirect", () => {
  const old = "https://homehub-tw.onrender.com";

  it("does nothing unless explicitly enabled", () => {
    expect(legacyRedirect(new Request(old), false)).toBeUndefined();
  });

  it("preserves public paths without query or inherited fragment", () => {
    const response = legacyRedirect(new Request(old + "/buy?code=private"), true);
    expect(response?.status).toBe(302);
    expect(response?.headers.get("location")).toBe("https://arelvoni.onrender.com/buy#");
    expect(response?.headers.get("cache-control")).toBe("no-store");
  });

  it("does not forward arbitrary paths or destinations", () => {
    const response = legacyRedirect(new Request(old + "//evil.example/?token=private"), true);
    expect(response?.headers.get("location")).toBe("https://arelvoni.onrender.com/#");
  });

  it("rejects write requests rather than forwarding credentials", () => {
    const response = legacyRedirect(new Request(old, { method: "POST" }), true);
    expect(response?.status).toBe(405);
    expect(response?.headers.has("location")).toBe(false);
  });
});
