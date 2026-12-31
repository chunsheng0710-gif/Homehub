import { expect, it } from "vitest";
import { sameRevision, revisionInput } from "@/lib/listing-revision";
import { listingPriceTwd, priceInput } from "@/lib/listing-price";
const id = "82000000-0000-4000-8000-000000000001";
const lid = "52000000-0000-4000-8000-000000000001";
const original = { title: "隔離測試", price: 1000001, description: "說明", photos: [id, lid] };
const request = {
  expectedOwner: id,
  lid,
  action: "apply",
  token: id,
  rights: true,
  adDeclaration: "mandate-signed-ad-v2",
  payload: original,
};
it("binds public edits to a version and a fresh declaration", () => {
  expect(revisionInput.safeParse(request).success).toBe(true);
  for (const change of [
    { adDeclaration: undefined },
    { token: null },
    { rights: false },
    { payload: null },
    { actor: lid },
  ])
    expect(revisionInput.safeParse({ ...request, ...change }).success).toBe(false);
});
it("rejects unexpected fields, duplicate photos, unsafe copy and fractional dollars", () => {
  for (const change of [
    { price: 1.5 },
    { photos: [id, id] },
    { description: "https://example.test" },
    { agent_id: id },
    { title: "  " },
  ])
    expect(
      revisionInput.safeParse({ ...request, payload: { ...original, ...change } }).success,
    ).toBe(false);
});
it("detects a cover change and preserves every dollar on a round trip", () => {
  expect(sameRevision(original, { ...original, photos: [lid, id] })).toBe(false);
  for (const mode of ["sale", "rent"] as const)
    expect(
      sameRevision(original, {
        ...original,
        price: listingPriceTwd(priceInput(original.price, mode), mode),
      }),
    ).toBe(true);
});
