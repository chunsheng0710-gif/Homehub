// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { servePublicPhoto } from "@/lib/public-photo.server";

const listing = "51000000-0000-4000-8000-000000000001";
const id = "51000000-0000-4000-8000-000000000002";
const base = "https://example.test/api/listing-photos/" + listing;
const row = {
  id,
  listing_id: listing,
  object_path: listing + "/" + id + ".webp",
  thumbnail_path: listing + "/" + id + "-thumb.webp",
  mime_type: "image/webp",
};
const dependencies = () => ({
  visible: vi.fn().mockResolvedValue(true),
  rows: vi.fn().mockResolvedValue([row]),
  download: vi.fn().mockResolvedValue(new Blob([readFileSync("tests/generated-photos/640.webp")])),
});
describe("public photo delivery", () => {
  it("returns only ready photo IDs and never storage paths", async () => {
    const deps = dependencies();
    const response = await servePublicPhoto(new Request(base), deps);
    expect(await response.json()).toEqual({ ids: [id] });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(deps.download).not.toHaveBeenCalled();
  });

  it("denies unpublished listings before reading private data", async () => {
    const deps = dependencies();
    deps.visible.mockResolvedValue(false);
    const response = await servePublicPhoto(new Request(base + "/" + id + "/main"), deps);
    expect(response.status).toBe(404);
    expect(deps.rows).not.toHaveBeenCalled();
    expect(deps.download).not.toHaveBeenCalled();
  });

  it("checks visibility again after reading actual bytes", async () => {
    const deps = dependencies();
    deps.visible.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const response = await servePublicPhoto(new Request(base + "/" + id + "/thumb"), deps);
    expect(response.status).toBe(404);
    expect(deps.download).toHaveBeenCalledWith(row.thumbnail_path);
    expect((await response.arrayBuffer()).byteLength).toBe(0);
  });

  it("serves real image bytes without caching or redirecting", async () => {
    const deps = dependencies();
    const response = await servePublicPhoto(new Request(base + "/" + id + "/thumb"), deps);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(deps.rows).toHaveBeenCalledTimes(2);
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it("rejects a full-size image stored at the thumbnail path", async () => {
    const deps = dependencies();
    deps.download.mockResolvedValue(new Blob([readFileSync("tests/generated-photos/2560.webp")]));
    const response = await servePublicPhoto(new Request(base + "/" + id + "/thumb"), deps);
    expect(response.status).toBe(404);
    expect((await response.arrayBuffer()).byteLength).toBe(0);
  });

  it("rejects real GPS metadata in a public photo", async () => {
    const deps = dependencies();
    deps.download.mockResolvedValue(new Blob([readFileSync("tests/generated-photos/gps.webp")]));
    const response = await servePublicPhoto(new Request(base + "/" + id + "/main"), deps);
    expect(response.status).toBe(404);
  });

  it("rejects foreign paths and a row removed during download", async () => {
    const deps = dependencies();
    deps.rows.mockResolvedValueOnce([{ ...row, object_path: "foreign.jpg" }]);
    expect((await servePublicPhoto(new Request(base + "/" + id + "/main"), deps)).status).toBe(404);
    expect(deps.download).not.toHaveBeenCalled();
    deps.rows.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    expect((await servePublicPhoto(new Request(base + "/" + id + "/main"), deps)).status).toBe(404);
  });
});
