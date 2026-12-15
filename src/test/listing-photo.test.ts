import { describe, expect, it } from "vitest";
import {
  detectImage,
  isCleanJpeg,
  MAX_PHOTO_BYTES,
  safeSourceDimensions,
  sourceDimensions,
} from "@/lib/listing-photo";

describe("photo content gate", () => {
  it("rejects disguised and truncated data", () => {
    expect(detectImage(new Uint8Array(20))).toBeNull();
    expect(isCleanJpeg(new Uint8Array([255, 216, 255, 217]))).toBe(false);
  });
  it("rejects oversized data", () => {
    expect(detectImage(new Uint8Array(MAX_PHOTO_BYTES + 1))).toBeNull();
  });
  it("recognizes PNG and WebP signatures", () => {
    expect(detectImage(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]))).toBe(
      "image/png",
    );
    expect(detectImage(new TextEncoder().encode("RIFF0000WEBP"))).toBe("image/webp");
  });
  it("rejects EXIF and comment segments", () => {
    for (const marker of [225, 254]) {
      expect(
        isCleanJpeg(
          new Uint8Array([255, 216, 255, marker, 0, 8, 69, 120, 105, 102, 0, 0, 255, 217]),
        ),
      ).toBe(false);
    }
  });
});

describe("pre-decode memory gate", () => {
  it("rejects unsafe pixel budgets", () => {
    expect(safeSourceDimensions([20000, 10000])).toBe(false);
    expect(safeSourceDimensions([6000, 4000])).toBe(true);
    expect(safeSourceDimensions(null)).toBe(false);
  });
  it("rejects unknown dimensions", () => {
    expect(sourceDimensions(new Uint8Array(32))).toBeNull();
  });
});
