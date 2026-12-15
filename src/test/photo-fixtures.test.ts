// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { isCleanJpeg, sourceDimensions } from "@/lib/listing-photo";
import { cleanWebp, transformVariants } from "@/lib/photo-decoder.server";
import { recoverPendingPhoto } from "@/lib/photo-recovery.server";

const fixture = (name: string) => new Uint8Array(readFileSync("tests/generated-photos/" + name));

describe("real encoded photo fixtures", () => {
  it("rejects GPS-bearing JPEG and WebP", () => {
    expect(isCleanJpeg(fixture("gps.jpg"))).toBe(false);
    expect(cleanWebp(fixture("gps.webp"))).toBe(false);
  });
  it("accepts clean encoded variants at both sizes", () => {
    for (const edge of [2560, 640]) {
      expect(isCleanJpeg(fixture(edge + ".jpg"))).toBe(true);
      expect(cleanWebp(fixture(edge + ".webp"))).toBe(true);
      expect(Math.max(...sourceDimensions(fixture(edge + ".jpg"))!)).toBe(edge);
      expect(Math.max(...sourceDimensions(fixture(edge + ".webp"))!)).toBe(edge);
    }
  });
  it("validates actual encoded responses from a simulated binding", async () => {
    const input = vi.fn(() => ({
      transform: ({ width }: { width: number }) => ({
        output: async () => ({
          response: () => new Response(fixture(width + ".webp")),
        }),
      }),
    }));
    const variants = await transformVariants({ input }, fixture("2560.jpg"));
    expect(variants.format).toBe("image/webp");
    expect(sourceDimensions(variants.main)).toEqual([2560, 1440]);
    expect(sourceDimensions(variants.thumbnail)).toEqual([640, 360]);
    expect(input).toHaveBeenCalledTimes(2);
  });
  it("falls back to JPEG when WebP responses contain GPS metadata", async () => {
    const input = vi.fn(() => ({
      transform: ({ width }: { width: number }) => ({
        output: async ({ format }: { format: string }) => ({
          response: () =>
            new Response(fixture(format === "image/webp" ? "gps.webp" : width + ".jpg")),
        }),
      }),
    }));
    const variants = await transformVariants({ input }, fixture("2560.jpg"));
    expect(variants.format).toBe("image/jpeg");
    expect(sourceDimensions(variants.thumbnail)).toEqual([640, 360]);
  });
});

describe("photo recovery failure", () => {
  const claim = { id: "photo", token: "token", paths: ["main", "thumb"] };
  it("never releases a claim when storage deletion fails", async () => {
    const finish = vi.fn();
    await expect(
      recoverPendingPhoto("photo", {
        claim: vi.fn().mockResolvedValue(claim),
        remove: vi.fn().mockRejectedValue(new Error("offline")),
        finish,
      }),
    ).rejects.toThrow("offline");
    expect(finish).not.toHaveBeenCalled();
  });
  it("does not touch objects without a claim", async () => {
    const remove = vi.fn();
    const finish = vi.fn();
    expect(
      await recoverPendingPhoto("photo", {
        claim: vi.fn().mockResolvedValue(null),
        remove,
        finish,
      }),
    ).toBe(false);
    expect(remove).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
  });
  it("passes the exact claim token after deleting both objects", async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const finish = vi.fn().mockResolvedValue(true);
    expect(
      await recoverPendingPhoto("photo", {
        claim: vi.fn().mockResolvedValue(claim),
        remove,
        finish,
      }),
    ).toBe(true);
    expect(remove).toHaveBeenCalledWith(["main", "thumb"]);
    expect(finish).toHaveBeenCalledWith("photo", "token");
  });
});

describe("recovery consistency", () => {
  it("rejects a claim for a different photo without deleting files", async () => {
    const remove = vi.fn();
    const finish = vi.fn();
    await expect(
      recoverPendingPhoto("photo", {
        claim: vi.fn().mockResolvedValue({ id: "other", token: "token", paths: ["main"] }),
        remove,
        finish,
      }),
    ).rejects.toThrow("Invalid recovery claim");
    expect(remove).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
  });

  it("reports an expired recovery token without claiming success", async () => {
    const finish = vi.fn().mockResolvedValue(false);
    expect(
      await recoverPendingPhoto("photo", {
        claim: vi.fn().mockResolvedValue({ id: "photo", token: "token", paths: ["main"] }),
        remove: vi.fn().mockResolvedValue(undefined),
        finish,
      }),
    ).toBe(false);
    expect(finish).toHaveBeenCalledWith("photo", "token");
  });
});
