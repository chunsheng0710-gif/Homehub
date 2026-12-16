import { AsyncLocalStorage } from "node:async_hooks";
import type { ImagesBinding } from "@/lib/photo-decoder.server";
import { createNodePhotoBinding } from "@/lib/photo-node-decoder.server";

const runtime = new AsyncLocalStorage<ImagesBinding | undefined>();

export function withPhotoRuntime<T>(env: unknown, work: () => T): T {
  const candidate =
    typeof env === "object" && env !== null && "IMAGES" in env ? env.IMAGES : undefined;
  const binding =
    typeof candidate === "object" &&
    candidate !== null &&
    "input" in candidate &&
    typeof candidate.input === "function"
      ? (candidate as ImagesBinding)
      : undefined;
  const python = process.env["HOMEHUB_PHOTO_PYTHON"];
  const script = process.env["HOMEHUB_PHOTO_SCRIPT"];
  const nodeBinding = python && script ? createNodePhotoBinding(python, script) : undefined;
  return runtime.run(binding ?? nodeBinding, work);
}

export function requirePhotoBinding(): ImagesBinding {
  const binding = runtime.getStore();
  if (!binding) throw new Error("Image binding unavailable");
  return binding;
}

// Explicit release gate. No environment flag can bypass this before real integration acceptance.
export function requirePhotoUploadVerified(): void {
  throw new Error("照片完整解碼服務尚未驗收");
}
