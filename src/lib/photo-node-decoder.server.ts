import { execFile } from "node:child_process";
import { isAbsolute } from "node:path";
import type { ImagesBinding } from "@/lib/photo-decoder.server";
import { isCleanJpeg, MAX_PHOTO_BYTES } from "@/lib/listing-photo";

let decoding = false;

async function readInput(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_PHOTO_BYTES) throw new Error("Photo input too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  if (!isCleanJpeg(bytes)) throw new Error("Unsafe decoder input");
  return bytes;
}

// Candidate for Render Node. Trusted absolute paths only; never supplied by an HTTP request.
// Not connected to the production upload route until the integration gate passes.
export function createNodePhotoBinding(python: string, script: string): ImagesBinding {
  if (!isAbsolute(python) || !isAbsolute(script)) throw new Error("Invalid decoder configuration");
  return {
    input: (stream) => ({
      transform: ({ width, height, fit }) => ({
        output: async ({ format, quality }) => {
          if (
            width !== height ||
            ![2560, 640].includes(width) ||
            fit !== "scale-down" ||
            !["image/webp", "image/jpeg"].includes(format) ||
            !Number.isInteger(quality) ||
            quality < 1 ||
            quality > 100
          )
            throw new Error("Invalid decoder options");
          if (decoding) throw new Error("Image decoder busy");
          decoding = true;
          try {
            const bytes = await readInput(stream);
            const result = await new Promise<Buffer>((resolve, reject) => {
              const child = execFile(
                python,
                [
                  "-I",
                  script,
                  String(width),
                  format === "image/webp" ? "WEBP" : "JPEG",
                  String(quality),
                ],
                {
                  encoding: "buffer",
                  timeout: 15000,
                  killSignal: "SIGKILL",
                  maxBuffer: MAX_PHOTO_BYTES,
                  env: { LANG: "C.UTF-8" },
                },
                (error, stdout) => {
                  if (error) reject(new Error("Image decoder failed"));
                  else resolve(stdout);
                },
              );
              child.stdin?.on("error", () => {
                child.kill("SIGKILL");
              });
              child.stdin?.end(bytes);
            });
            return { response: () => new Response(new Uint8Array(result)) };
          } finally {
            decoding = false;
          }
        },
      }),
    }),
  };
}
