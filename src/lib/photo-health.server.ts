import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  requirePhotoUploadVerified,
  requirePhotoBinding,
  withPhotoRuntime,
} from "./photo-runtime.server";
import { transformVariants } from "./photo-decoder.server";
import { randomUUID } from "node:crypto";

type Failure =
  | "runtime"
  | "authorization"
  | "listing"
  | "database"
  | "storage"
  | "accounting"
  | "busy"
  | "queue_timeout"
  | "decode_timeout"
  | "capacity"
  | "processing"
  | "write"
  | "read"
  | "cleanup"
  | "upload"
  | "draft"
  | "publish";
let ok = 0,
  failed = 0;
export function uploadFinished(success: boolean) {
  if (success) ok++;
  else failed++;
}
export function photoCounts() {
  return { ok, total: ok + failed, memory: Math.round(process.memoryUsage().rss / 1048576) };
}
const history: { stage: Failure; at: string }[] = [];
export function incident<T extends Failure>(stage: T) {
  history.unshift({ stage, at: new Date().toISOString() });
  history.length = Math.min(history.length, 12);
  console.warn("ARELVONI_PHOTO", stage);
  return stage;
}
export function recordProcessingFailure(error: unknown) {
  const attempts =
    error instanceof Error && error.cause instanceof AggregateError ? error.cause.errors : [error];
  if (
    attempts.some(
      (e) => e instanceof Error && e.message === "Decoder memory accounting unavailable",
    )
  )
    return incident("accounting");
  for (const [message, stage] of [
    ["Decoder memory headroom insufficient", "capacity"],
    ["HEIC decoder busy", "busy"],
    ["Decoder queue timeout", "queue_timeout"],
    ["Decoder child timeout", "decode_timeout"],
  ] as const)
    if (attempts.some((e) => e instanceof Error && e.message === message)) return incident(stage);
  return incident("processing");
}
export function recentFailures() {
  return history.slice();
}
let running = false,
  next = 0;
export async function privatePhotoCheck() {
  if (running || Date.now() < next) return "cooldown";
  running = true;
  next = Date.now() + 30000;
  let stage: Failure = "runtime";
  const paths: string[] = [];
  try {
    requirePhotoUploadVerified("raster");
    stage = "authorization";
    const resultStage = await bucketStatus();
    if (resultStage !== "private-ok") return incident(resultStage);
    stage = "processing";
    const v = await probePair();
    const bucket = supabaseAdmin.storage.from("listing-photos");
    const prefix = "founder-check/" + randomUUID();
    let result: "ok" | Failure = "ok";
    try {
      for (const [name, bytes] of [
        ["main", v.main],
        ["thumb", v.thumbnail],
      ] as const) {
        stage = "write";
        const path = prefix + "/" + name + (v.format === "image/webp" ? ".webp" : ".jpg");
        paths.push(path);
        const upload = await bucket.upload(path, bytes, {
          contentType: v.format,
          upsert: false,
          cacheControl: "0",
        });
        if (upload.error) throw new Error();
        stage = "read";
        const read = await bucket.download(path, {}, { cache: "no-store" });
        if (
          read.error ||
          !read.data ||
          !Buffer.from(await read.data.arrayBuffer()).equals(Buffer.from(bytes))
        )
          throw new Error();
      }
    } catch {
      result = incident(stage);
    } finally {
      stage = "cleanup";
      const removed = await bucket.remove(paths);
      if (
        removed.error ||
        !removed.data ||
        !paths.every((path) => removed.data.some((o) => o.name === path))
      )
        result = incident("cleanup");
    }
    return result;
  } catch (error) {
    if (stage === "processing") return recordProcessingFailure(error);
    return incident(stage);
  } finally {
    running = false;
  }
}

async function bucketStatus() {
  const { data: meta, error } = await supabaseAdmin.storage.getBucket("listing-photos");
  if (error || !meta) return "authorization" as const;
  if (
    meta.public !== false ||
    Number(meta.file_size_limit) !== 3145728 ||
    !["image/jpeg", "image/webp"].every((t) => meta.allowed_mime_types?.includes(t))
  )
    return "storage" as const;

  return "private-ok" as const;
}
export async function reportPhotoHealth() {
  const status = await bucketStatus();
  console.info("ARELVONI_PHOTO_BOOT", status);
  if (status !== "private-ok") return;
  // Exercise the running process's actual admission policy once. Never write to storage.
  await withPhotoRuntime(undefined, async () => {
    requirePhotoUploadVerified("raster");
    try {
      await probePair();
      console.info("ARELVONI_PHOTO_RASTER ready");
    } catch (error) {
      recordProcessingFailure(error);
    }
  });
}

function probePair() {
  // Fixed generated sample. No client supplied path, file or listing ID.
  const sample = Buffer.from(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAHgAyADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCXgKacAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//2Q==",
    "base64",
  );
  return transformVariants(requirePhotoBinding(), sample);
}
