// @vitest-environment node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { decodeHeicVariants } from "@/lib/photo-heic-candidate.server";
import { cleanWebp } from "@/lib/photo-decoder.server";
import { isCleanJpeg, MAX_PHOTO_BYTES, sourceDimensions } from "@/lib/listing-photo";
import { storeVariants, removeVariants } from "@/lib/photo-storage.server";
import { requirePhotoUploadVerified } from "@/lib/photo-runtime.server";

const decode = (data: Uint8Array, jpegOnly = false) =>
  decodeHeicVariants(
    process.env["HOMEHUB_TEST_PHOTO_PYTHON"] ?? resolve(".homehub-photo-runtime/bin/python"),
    resolve("scripts/photo-heic-decode.py"),
    data,
    jpegOnly,
  );
const fixture = () => new Uint8Array(readFileSync("tests/generated-photos/gps.heic"));
const paths: [string, string] = ["synthetic/main.webp", "synthetic/thumb.webp"];

function memoryStorage() {
  const objects = new Map<string, Uint8Array>();
  const storage = {
    put: vi.fn(async (path: string, bytes: Uint8Array, _format: string) => {
      if (objects.has(path)) throw new Error("Duplicate");
      objects.set(path, bytes);
    }),
    remove: vi.fn(async (names: string[]) => {
      for (const path of names) objects.delete(path);
    }),
    finish: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  };
  return { objects, storage };
}

describe("isolated HEIC candidate integration", () => {
  it("passes real decoded bytes through storage and deletion compensation", async () => {
    const result = await decode(fixture());
    expect(result.format).toBe("image/webp");
    expect(cleanWebp(result.main)).toBe(true);
    expect(cleanWebp(result.thumbnail)).toBe(true);
    expect(sourceDimensions(result.main)).toEqual([2560, 1920]);
    expect(sourceDimensions(result.thumbnail)).toEqual([640, 480]);

    const { objects, storage } = memoryStorage();
    await storeVariants(storage, paths, result.main, result.thumbnail, result.format);
    expect(objects.get(paths[0])).toEqual(result.main);
    expect(objects.get(paths[1])).toEqual(result.thumbnail);
    expect(storage.finish).toHaveBeenCalledTimes(1);
    await removeVariants(storage, paths);
    expect(objects.size).toBe(0);
    expect(storage.release).toHaveBeenCalledTimes(1);

    storage.put.mockRejectedValueOnce(new Error("storage failure"));
    await expect(
      storeVariants(storage, paths, result.main, result.thumbnail, result.format),
    ).rejects.toThrow("storage failure");
    expect(objects.size).toBe(0);

    storage.put
      .mockImplementationOnce(async (path, bytes) => {
        objects.set(path, bytes);
      })
      .mockRejectedValueOnce(new Error("thumbnail failure"));
    await expect(
      storeVariants(storage, paths, result.main, result.thumbnail, result.format),
    ).rejects.toThrow("thumbnail failure");
    expect(objects.size).toBe(0);
    expect(storage.finish).toHaveBeenCalledTimes(1);
    expect(storage.release).toHaveBeenCalledTimes(3);
  }, 90000);

  it("validates the actual JPEG-only candidate transport output", async () => {
    const result = await decode(fixture(), true);
    expect(result.format).toBe("image/jpeg");
    expect(isCleanJpeg(result.main)).toBe(true);
    expect(isCleanJpeg(result.thumbnail)).toBe(true);
    expect(result.main.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(result.thumbnail.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(sourceDimensions(result.main)).toEqual([2560, 1920]);
    expect(sourceDimensions(result.thumbnail)).toEqual([640, 480]);
    expect(() => requirePhotoUploadVerified()).toThrow("照片完整解碼服務尚未驗收");
  }, 90000);

  it("releases only after a real subprocess timeout and serves the queued decode", async () => {
    const data = fixture();
    const timed = decodeHeicVariants(
      process.env["HOMEHUB_TEST_PHOTO_PYTHON"] ?? resolve(".homehub-photo-runtime/bin/python"),
      resolve("tests/integration/photo-slow-fixture.py"),
      data,
      true,
    );
    const rejection = expect(timed).rejects.toThrow("HEIC decode terminated");
    const queued = decode(data, true);
    await expect(decode(data)).rejects.toThrow("HEIC decoder busy");
    await rejection;
    expect((await queued).format).toBe("image/jpeg");
  }, 90000);

  it("queues one decode and rejects excess or malformed input without opening the release gate", async () => {
    const data = fixture();
    const first = decode(data);
    const second = decode(data);
    await expect(decode(data)).rejects.toThrow("HEIC decoder busy");
    await Promise.all([first, second]);
    await expect(decode(data.slice(0, 24))).rejects.toThrow("HEIC image processing failed");
    await expect(decode(new Uint8Array(16 * 1024 * 1024 + 1))).rejects.toThrow(
      "Invalid HEIC input",
    );
    expect(() => requirePhotoUploadVerified()).toThrow("照片完整解碼服務尚未驗收");
  }, 90000);
});
