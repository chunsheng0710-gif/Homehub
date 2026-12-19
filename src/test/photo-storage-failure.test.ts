// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { removeVariants, storeVariants } from "@/lib/photo-storage.server";

const paths: [string, string] = ["synthetic/main.webp", "synthetic/thumb.webp"];
const main = () => new Uint8Array(readFileSync("tests/generated-photos/2560.webp"));
const thumb = () => new Uint8Array(readFileSync("tests/generated-photos/640.webp"));

function fixture() {
  const objects = new Map<string, Uint8Array>();
  const storage = {
    put: vi.fn(async (path: string, bytes: Uint8Array, _format: string) => {
      objects.set(path, bytes);
    }),
    remove: vi.fn(async (names: string[]) => {
      for (const name of names) objects.delete(name);
    }),
    finish: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  };
  return { objects, storage };
}

describe("photo storage durable failure boundaries", () => {
  it("retains the pending record when partial upload cleanup fails", async () => {
    const { objects, storage } = fixture();
    storage.put
      .mockImplementationOnce(async (path, bytes) => {
        objects.set(path, bytes);
      })
      .mockRejectedValueOnce(new Error("thumbnail write failed"));
    storage.remove.mockRejectedValueOnce(new Error("cleanup failed"));
    await expect(storeVariants(storage, paths, main(), thumb(), "image/webp")).rejects.toThrow(
      "cleanup failed",
    );
    expect(objects.has(paths[0])).toBe(true);
    expect(storage.finish).not.toHaveBeenCalled();
    expect(storage.release).not.toHaveBeenCalled();
  });

  it("never deletes either object when confirmation outcome is unknown", async () => {
    const { objects, storage } = fixture();
    storage.finish.mockRejectedValueOnce(new Error("confirmation response lost"));
    await expect(storeVariants(storage, paths, main(), thumb(), "image/webp")).rejects.toThrow(
      "confirmation response lost",
    );
    expect(objects.get(paths[0])).toEqual(main());
    expect(objects.get(paths[1])).toEqual(thumb());
    expect(storage.remove).not.toHaveBeenCalled();
    expect(storage.release).not.toHaveBeenCalled();
  });

  it("never releases the record before deletion is confirmed", async () => {
    const { objects, storage } = fixture();
    await storeVariants(storage, paths, main(), thumb(), "image/webp");
    storage.remove.mockRejectedValueOnce(new Error("delete failed"));
    await expect(removeVariants(storage, paths)).rejects.toThrow("delete failed");
    expect(objects.size).toBe(2);
    expect(storage.release).not.toHaveBeenCalled();
    await removeVariants(storage, paths);
    expect(objects.size).toBe(0);
    expect(storage.release).toHaveBeenCalledTimes(1);
  });

  it("surfaces failed record release after object cleanup without confirming publication", async () => {
    const { objects, storage } = fixture();
    storage.put.mockRejectedValueOnce(new Error("upload failed"));
    storage.release.mockRejectedValueOnce(new Error("record release failed"));
    await expect(storeVariants(storage, paths, main(), thumb(), "image/webp")).rejects.toThrow(
      "record release failed",
    );
    expect(objects.size).toBe(0);
    expect(storage.remove).toHaveBeenCalledWith(paths);
    expect(storage.finish).not.toHaveBeenCalled();
  });
});
