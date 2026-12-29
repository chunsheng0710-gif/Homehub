import { afterEach, expect, it, vi } from "vitest";
import { withPhotoRuntime, requirePhotoUploadVerified } from "@/lib/photo-runtime.server";
import { photoService } from "@/lib/photo-service.server";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
const service = photoService("owner", "listing");
function configure() {
  vi.stubEnv("HOMEHUB_PHOTO_RELEASE", "raster-v1");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  vi.stubEnv("SUPABASE_URL", "http://127.0.0.1");
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
it("fails closed without release approval, secret or runtime", async () => {
  configure();
  vi.stubEnv("HOMEHUB_PHOTO_RELEASE", "");
  expect(await service.available()).toBe(false);
  configure();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  await expect(service.reserve("image/jpeg")).rejects.toThrow();
  configure();
  expect(() => requirePhotoUploadVerified()).toThrow();
  expect(await service.available()).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("requires a positive database decision and checks returned paths", async () => {
  await withPhotoRuntime({ IMAGES: { input: vi.fn() } }, async () => {
    expect(() => requirePhotoUploadVerified()).toThrow();
    configure();
    rpc
      .mockResolvedValueOnce({ data: true, error: {} })
      .mockResolvedValueOnce({ data: true, error: null });
    expect(await service.available()).toBe(false);
    expect(await service.available()).toBe(true);
    expect(rpc).toHaveBeenCalledWith("listing_photo_service_v1", {
      _owner: "owner",
      _listing: "listing",
      _mime: null,
      _finish: null,
    });
    rpc.mockResolvedValueOnce({
      data: {
        id: "51000000-0000-4000-8000-000000000001",
        object_path: "other/a.webp",
        thumbnail_path: "other/t.webp",
      },
    });
    await expect(service.reserve("image/webp")).rejects.toThrow(/reservation/);
    rpc.mockResolvedValueOnce({ data: false });
    await expect(service.finish("image/webp", "id")).rejects.toThrow();
  });
});
