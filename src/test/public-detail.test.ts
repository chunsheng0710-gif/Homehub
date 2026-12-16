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
const normalized = {
  id,
  main_area_ping: null,
  ancillary_area_ping: null,
  shared_area_ping: null,
  parking_area_ping: null,
  management_fee_monthly: null,
  deposit_months: null,
  minimum_lease_months: null,
  pets_allowed: null,
  smoking_allowed: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.maybeSingle.mockReset();
});

describe("public detail access", () => {
  it("rejects sample and malformed ids before querying", async () => {
    expect(await getPublicListing("s-101")).toBeNull();
    expect(await getPublicListing("invalid")).toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("uses only the public projection and explicit id", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { id }, error: null });
    expect(await getPublicListing(id)).toEqual(normalized);
    expect(mocks.from).toHaveBeenCalledWith("public_property_listings");
    expect(mocks.select).toHaveBeenCalledWith(PUBLIC_COLUMNS);
    expect(mocks.eq).toHaveBeenCalledWith("id", id);
  });
  it("preserves explicitly supplied zero and false values", async () => {
    const data = { id, management_fee_monthly: 0, pets_allowed: false, main_area_ping: 12.5 };
    mocks.maybeSingle.mockResolvedValue({ data, error: null });
    expect(await getPublicListing(id)).toEqual({ ...normalized, ...data });
  });
  it("rechecks visibility rather than returning a cached listing", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: { id }, error: null });
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect(await getPublicListing(id)).toEqual(normalized);
    expect(await getPublicListing(id)).toBeNull();
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });
  it("distinguishes database failure from an absent listing", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { code: "offline" } });
    await expect(getPublicListing(id)).rejects.toThrow("公開物件載入失敗");
  });
});
