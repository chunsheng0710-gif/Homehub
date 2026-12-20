import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { from, select, eq, maybeSingle };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));

import { getPublicListing, PUBLIC_COLUMNS } from "@/lib/public-listings";

const id = "12345678-1234-4234-8234-123456789012";
beforeEach(() => vi.clearAllMocks());

describe("public detail access", () => {
  it("rejects sample and malformed ids before querying", async () => {
    expect(await getPublicListing("s-101")).toBeNull();
    expect(await getPublicListing("invalid")).toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("uses only the public projection and explicit id", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { id }, error: null });
    expect(await getPublicListing(id)).toEqual({ id });
    expect(mocks.from).toHaveBeenCalledWith("public_beta_property_listings");
    expect(mocks.select).toHaveBeenCalledWith(PUBLIC_COLUMNS);
    expect(mocks.eq).toHaveBeenCalledWith("id", id);
  });
  it("rechecks visibility rather than returning a cached listing", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: { id }, error: null });
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect(await getPublicListing(id)).toEqual({ id });
    expect(await getPublicListing(id)).toBeNull();
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });
  it("distinguishes database failure from an absent listing", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { code: "offline" } });
    await expect(getPublicListing(id)).rejects.toThrow("公開物件載入失敗");
  });
});
