// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isCleanJpeg, normalizeCanvasJpeg, sourceDimensions } from "@/lib/listing-photo";

const fixture = (name: string) => new Uint8Array(readFileSync("tests/generated-photos/" + name));
function insert(bytes: Uint8Array, segment: number[]) {
  const result = new Uint8Array(bytes.length + segment.length);
  result.set(bytes.subarray(0, 2));
  result.set(segment, 2);
  result.set(bytes.subarray(2), 2 + segment.length);
  return result;
}
describe("browser canvas JPEG normalization", () => {
  it("removes EXIF, ICC and comment markers without weakening the original validator", () => {
    const clean = fixture("2560.jpg");
    const withMetadata = insert(
      clean,
      [255, 225, 0, 6, 1, 2, 3, 4, 255, 226, 0, 6, 5, 6, 7, 8, 255, 254, 0, 4, 9, 10],
    );
    expect(isCleanJpeg(withMetadata)).toBe(false);
    expect(normalizeCanvasJpeg(withMetadata)).toEqual(clean);
    expect(isCleanJpeg(clean)).toBe(true);
    expect(normalizeCanvasJpeg(clean)).toEqual(clean);
  });

  it("normalizes the real synthetic GPS fixture", () => {
    const gps = fixture("gps.jpg");
    expect(isCleanJpeg(gps)).toBe(false);
    const clean = normalizeCanvasJpeg(gps);
    expect(clean).not.toBeNull();
    expect(isCleanJpeg(clean!)).toBe(true);
    expect(sourceDimensions(clean!)).toEqual([2560, 1440]);
  });

  it("fails closed for malformed metadata, Adobe markers and trailing data", () => {
    const clean = fixture("2560.jpg");
    expect(normalizeCanvasJpeg(insert(clean, [255, 225, 255, 255]))).toBeNull();
    expect(normalizeCanvasJpeg(insert(clean, [255, 238, 0, 4, 0, 0]))).toBeNull();
    const trailing = new Uint8Array(clean.length + 1);
    trailing.set(clean);
    expect(normalizeCanvasJpeg(trailing)).toBeNull();
  });
});
