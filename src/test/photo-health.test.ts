import { it, expect, vi, afterEach } from "vitest";
const storage = vi.hoisted(() => ({
  getBucket: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: storage.rpc,
    storage: { getBucket: storage.getBucket, from: () => storage },
  },
}));
vi.mock("@/lib/photo-runtime.server", () => ({
  requirePhotoBinding: () => ({}),
  requirePhotoUploadVerified: () => undefined,
}));
vi.mock("@/lib/photo-decoder.server", () => ({
  transformVariants: () => ({
    main: Buffer.from("a"),
    thumbnail: Buffer.from("b"),
    format: "image/jpeg",
  }),
}));
afterEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});
function configure() {
  storage.getBucket.mockResolvedValue({
    data: {
      public: false,
      file_size_limit: 3145728,
      allowed_mime_types: ["image/jpeg", "image/webp"],
    },
  });
  storage.upload.mockResolvedValue({ error: null });
  storage.download.mockImplementation(async (path: string) => ({
    data: { arrayBuffer: async () => Buffer.from(path.endsWith("main.jpg") ? "a" : "b") },
  }));
  storage.remove.mockImplementation(async (paths: string[]) => ({
    data: paths.map((name) => ({ name })),
  }));
}
it("rejects a public bucket before any write", async () => {
  configure();
  storage.getBucket.mockResolvedValue({ data: { public: true } });
  const { privatePhotoCheck } = await import("@/lib/photo-health.server");
  expect(await privatePhotoCheck()).toBe("storage");
  expect(storage.upload).not.toHaveBeenCalled();
});
it("isolates probe paths, throttles retries and removes both variants", async () => {
  configure();
  const { privatePhotoCheck } = await import("@/lib/photo-health.server");
  const pending = privatePhotoCheck();
  expect(await privatePhotoCheck()).toBe("cooldown");
  expect(await pending).toBe("ok");
  expect(await privatePhotoCheck()).toBe("cooldown");
  const paths = storage.upload.mock.calls.map((c) => c[0]);
  expect(paths).toHaveLength(2);
  for (const p of paths) expect(p).toMatch(/^founder-check\/[a-f0-9-]+\/(main|thumb)\.jpg$/);
  expect(storage.remove).toHaveBeenCalledWith(paths);
  expect(storage.rpc).not.toHaveBeenCalled();
});
it("never reports success on a mismatched read or unconfirmed cleanup", async () => {
  configure();
  storage.download.mockResolvedValue({ error: true });
  storage.remove.mockResolvedValue({ data: [] });
  const { privatePhotoCheck, recentFailures } = await import("@/lib/photo-health.server");
  expect(await privatePhotoCheck()).toBe("cleanup");
  expect(recentFailures().map((e) => e.stage)).toEqual(["cleanup", "read"]);
});
it("keeps photo actions locked and distinguishes bad credentials from an uneditable listing", async () => {
  const { photoService } = await import("@/lib/photo-service.server");
  const gate = photoService("owner", "listing");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_publishable_test");
  expect(await gate.check()).toBe("authorization");
  expect(storage.rpc).not.toHaveBeenCalled();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  storage.rpc
    .mockResolvedValueOnce({ status: 401, error: { code: "42501" } })
    .mockResolvedValueOnce({
      status: 403,
      error: { code: "42501", message: "Editable listing required" },
    });
  expect(await gate.check()).toBe("authorization");
  expect(await gate.check()).toBe("listing");
});
it("distinguishes constrained memory and unavailable accounting without exposing input", async () => {
  const { recordProcessingFailure, recentFailures } = await import("@/lib/photo-health.server");
  for (const [msg, expected] of [
    ["Decoder memory accounting unavailable", "accounting"],
    ["Decoder memory headroom insufficient", "capacity"],
    ["HEIC decoder busy", "busy"],
    ["Decoder queue timeout", "queue_timeout"],
    ["Decoder child timeout", "decode_timeout"],
    ["private filename", "processing"],
  ]) {
    expect(
      recordProcessingFailure(new Error("failed", { cause: new AggregateError([new Error(msg)]) })),
    ).toBe(expected);
  }
  expect(JSON.stringify(recentFailures())).not.toContain("private filename");
});
