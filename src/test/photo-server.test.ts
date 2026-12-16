import { describe, expect, it, vi } from "vitest";
import { cleanWebp, transformVariants } from "@/lib/photo-decoder.server";
import { removeVariants, storeVariants } from "@/lib/photo-storage.server";
import {
  requirePhotoBinding,
  requirePhotoUploadVerified,
  withPhotoRuntime,
} from "@/lib/photo-runtime.server";

describe("server photo safety", () => {
  it("rejects malformed WebP", () => {
    expect(cleanWebp(new TextEncoder().encode("RIFF0000WEBP"))).toBe(false);
  });

  it("rejects invalid input before calling a decoder", async () => {
    const input = vi.fn();
    await expect(transformVariants({ input }, new Uint8Array(20))).rejects.toThrow();
    expect(input).not.toHaveBeenCalled();
  });

  it("removes both variants and releases reservation on second write failure", async () => {
    const put = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("write"));
    const remove = vi.fn().mockResolvedValue(undefined);
    const release = vi.fn().mockResolvedValue(undefined);
    const finish = vi.fn();
    await expect(
      storeVariants(
        { put, remove, release, finish },
        ["main", "thumb"],
        new Uint8Array(1),
        new Uint8Array(1),
        "image/jpeg",
      ),
    ).rejects.toThrow("write");
    expect(remove).toHaveBeenCalledWith(["main", "thumb"]);
    expect(release).toHaveBeenCalledOnce();
    expect(finish).not.toHaveBeenCalled();
  });

  it("retains pending reservation when storage cleanup fails", async () => {
    const release = vi.fn();
    await expect(
      removeVariants({ remove: vi.fn().mockRejectedValue(new Error("storage")), release }, [
        "main",
        "thumb",
      ]),
    ).rejects.toThrow("storage");
    expect(release).not.toHaveBeenCalled();
  });
});

describe("photo runtime gate", () => {
  it("rejects missing binding and preserves the explicit release gate", () => {
    expect(() => requirePhotoBinding()).toThrow();
    expect(() => requirePhotoUploadVerified()).toThrow();
  });
  it("does not unlock upload when a Node decoder is configured", () => {
    vi.stubEnv("HOMEHUB_PHOTO_PYTHON", "/opt/homehub/python");
    vi.stubEnv("HOMEHUB_PHOTO_SCRIPT", "/opt/homehub/photo-decode.py");
    try {
      withPhotoRuntime({}, () => {
        expect(typeof requirePhotoBinding().input).toBe("function");
        expect(() => requirePhotoUploadVerified()).toThrow();
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("isolates bindings per asynchronous request", async () => {
    const a = { input: vi.fn() };
    const b = { input: vi.fn() };
    await Promise.all([
      withPhotoRuntime({ IMAGES: a }, async () => {
        await Promise.resolve();
        expect(requirePhotoBinding()).toBe(a);
      }),
      withPhotoRuntime({ IMAGES: b }, async () => {
        await Promise.resolve();
        expect(requirePhotoBinding()).toBe(b);
      }),
    ]);
    expect(() => requirePhotoBinding()).toThrow();
  });
});

describe("ambiguous photo confirmation", () => {
  it("preserves both objects when the confirmation response is lost", async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    const remove = vi.fn();
    const release = vi.fn();
    const finish = vi.fn().mockRejectedValue(new Error("connection lost after commit"));
    await expect(
      storeVariants(
        { put, remove, release, finish },
        ["main", "thumb"],
        new Uint8Array(1),
        new Uint8Array(1),
        "image/jpeg",
      ),
    ).rejects.toThrow("connection lost");
    expect(put).toHaveBeenCalledTimes(2);
    expect(remove).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });
});
