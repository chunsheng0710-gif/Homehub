// @vitest-environment node

import { resolve } from "node:path";
import { createNodePhotoBinding } from "@/lib/photo-node-decoder.server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanWebp, transformVariants, type ImagesBinding } from "@/lib/photo-decoder.server";
import { isCleanJpeg, MAX_PHOTO_BYTES, sourceDimensions } from "@/lib/listing-photo";

const fixture = (name: string) => new Uint8Array(readFileSync("tests/generated-photos/" + name));

// The isolated CI uses the same bounded subprocess candidate intended for Render.
function decoder(jpegOnly = false): ImagesBinding {
  const binding = createNodePhotoBinding(
    "/tmp/homehub-photo-venv/bin/python",
    resolve("scripts/photo-decode.py"),
  );
  if (!jpegOnly) return binding;
  return {
    input: (stream) => ({
      transform: (options) => ({
        output: (optionsOut) => {
          if (optionsOut.format === "image/webp") throw new Error("WebP unavailable");
          return binding.input(stream).transform(options).output(optionsOut);
        },
      }),
    }),
  };
}

describe("real isolated image decoding", () => {
  it("fully decodes and encodes two independent metadata-free WebP sizes", async () => {
    const result = await transformVariants(decoder(), fixture("2560.jpg"));
    expect(result.format).toBe("image/webp");
    expect(cleanWebp(result.main)).toBe(true);
    expect(cleanWebp(result.thumbnail)).toBe(true);
    expect(sourceDimensions(result.main)).toEqual([2560, 1440]);
    expect(sourceDimensions(result.thumbnail)).toEqual([640, 360]);
    expect(result.main.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.thumbnail.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
  });

  it("fully decodes and encodes both JPEG variants when WebP is unavailable", async () => {
    const result = await transformVariants(decoder(true), fixture("2560.jpg"));
    expect(result.format).toBe("image/jpeg");
    expect(isCleanJpeg(result.main)).toBe(true);
    expect(isCleanJpeg(result.thumbnail)).toBe(true);
    expect(sourceDimensions(result.thumbnail)).toEqual([640, 360]);
  });

  it("rejects a structurally accepted JPEG with an invalid Huffman table", async () => {
    const bytes = fixture("2560.jpg");
    let offset = 2;
    while (offset + 4 < bytes.length && bytes[offset + 1] !== 196) {
      const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
      offset += 2 + length;
    }
    expect(bytes[offset + 1]).toBe(196);
    bytes[offset + 5] = 255;
    expect(isCleanJpeg(bytes)).toBe(true);
    await expect(transformVariants(decoder(), bytes)).rejects.toThrow("Image processing failed");
  });

  it("serializes two complete pairs but rejects an unbounded queue", async () => {
    const binding = decoder();
    const first = transformVariants(binding, fixture("2560.jpg"));
    const next = transformVariants(binding, fixture("2560.jpg"));
    await expect(transformVariants(binding, fixture("2560.jpg"))).rejects.toThrow(/busy/);
    for (const pair of await Promise.all([first, next])) {
      expect(pair.format).toBe("image/webp");
      expect(sourceDimensions(pair.thumbnail)).toEqual([640, 360]);
    }
  });

  it("rejects wrong-size responses even when they are structurally clean", async () => {
    const wrong: ImagesBinding = {
      input: () => ({
        transform: () => ({
          output: async ({ format }) => ({
            response: () => new Response(fixture(format === "image/webp" ? "640.webp" : "640.jpg")),
          }),
        }),
      }),
    };
    await expect(transformVariants(wrong, fixture("2560.jpg"))).rejects.toThrow(
      "Image processing failed",
    );
  });
});
