// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import { checkHeifOwnership, requireHeifAccess } from "@/lib/heif-access.server";

describe("HEIF access boundary", () => {
  it("rejects mismatched identities before consulting the ownership RPC", async () => {
    const allowed = vi.fn(async () => ({ data: true, error: null }));
    await expect(requireHeifAccess("owner", "other", allowed)).rejects.toThrow("登入身分已變更");
    expect(allowed).not.toHaveBeenCalled();
  });

  it("rejects denied, missing and erroneous ownership results", async () => {
    for (const data of [false, null]) {
      await expect(
        requireHeifAccess("owner", "owner", async () => ({ data, error: null })),
      ).rejects.toThrow("無權處理照片");
    }
    await expect(
      requireHeifAccess("owner", "owner", async () => ({ data: true, error: "failure" })),
    ).rejects.toThrow("無權處理照片");
  });

  it("keeps even the approved owner locked and rejects a revoked permission recheck", async () => {
    const allowed = vi.fn(async () => ({ data: true, error: null }));
    await expect(requireHeifAccess("owner", "owner", allowed)).rejects.toThrow(
      "照片完整解碼服務尚未驗收",
    );
    expect(allowed).toHaveBeenCalledOnce();
    await expect(
      checkHeifOwnership("owner", "owner", async () => ({ data: false, error: null })),
    ).rejects.toThrow("無權處理照片");
  });
});
