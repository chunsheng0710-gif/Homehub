import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { listingQrMatrix } from "@/lib/listing-qr";

describe("offline QR code", () => {
  it("matches an independent Python qrcode version 4-L mask 0 reference", () => {
    const matrix = listingQrMatrix(
      "https://arelvoni.onrender.com/property/12345678-1234-4234-8234-000000000001",
    );
    expect(matrix).toHaveLength(33);
    const bits = matrix
      .flat()
      .map((v) => (v ? "1" : "0"))
      .join("");
    expect(createHash("sha256").update(bits).digest("hex")).toBe(
      "e38e004ed6e0a0014558e3bf561bc1b57faf97751677435f53bd5810e7c19619",
    );
  });

  it("rejects external and malformed URLs", () => {
    expect(() => listingQrMatrix("https://example.com")).toThrow();
  });
});
