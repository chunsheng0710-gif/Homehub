// @vitest-environment node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanWebp, transformVariants } from "@/lib/photo-decoder.server";
import { createNodePhotoBinding } from "@/lib/photo-node-decoder.server";
import { requirePhotoUploadVerified } from "@/lib/photo-runtime.server";
import { detectImage, isCleanJpeg, preparePhoto, sourceDimensions } from "@/lib/listing-photo";

const fixture = (name: string) => new Uint8Array(readFileSync("tests/generated-photos/" + name));
const binding = () =>
  createNodePhotoBinding(
    process.env["HOMEHUB_TEST_PHOTO_PYTHON"] ?? resolve(".homehub-photo-runtime/bin/python"),
    resolve("scripts/photo-decode.py"),
  );

describe("Phase 5.3 real decoder boundary", () => {
  it("runs the real Node/Pillow pipeline and validates both variants", async () => {
    const source = fixture("2560.jpg");
    const result = await transformVariants(binding(), source);
    expect(result.format).toBe("image/webp");
    expect(cleanWebp(result.main)).toBe(true);
    expect(cleanWebp(result.thumbnail)).toBe(true);
    expect(sourceDimensions(result.main)).toEqual([2560, 1440]);
    expect(sourceDimensions(result.thumbnail)).toEqual([640, 360]);
  }, 30000);

  it("rejects original GPS JPEG and truncated data before decoding", async () => {
    const source = fixture("gps.jpg");
    expect(isCleanJpeg(source)).toBe(false);
    await expect(transformVariants(binding(), source)).rejects.toThrow("Invalid upload input");
    await expect(transformVariants(binding(), fixture("2560.jpg").slice(0, -8))).rejects.toThrow();
  });

  it("fails closed on HEIC names, MIME and disguised ISO BMFF signatures", async () => {
    const signature = new Uint8Array([
      0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99, 0, 0, 0, 0, 104, 101, 105, 99, 109, 105,
      102, 49,
    ]);
    expect(detectImage(signature)).toBeNull();
    await expect(
      preparePhoto(new File([signature], "test.HEIC", { type: "image/heic" })),
    ).rejects.toThrow("HEIC");
    await expect(
      preparePhoto(new File([signature], "test.jpg", { type: "image/jpeg" })),
    ).rejects.toThrow("圖片格式不符");
  });

  it("keeps the upload release gate closed", () => {
    expect(() => requirePhotoUploadVerified()).toThrow("照片完整解碼服務尚未驗收");
  });
});
