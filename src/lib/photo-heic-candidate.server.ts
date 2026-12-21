// Integration candidate only. Do not import into the production upload endpoint.
import { execFile } from "node:child_process";
import { isAbsolute } from "node:path";
import { requireDecoderHeadroom, withPhotoAdmission } from "@/lib/photo-admission.server";
import { cleanWebp } from "@/lib/photo-decoder.server";
import { isCleanJpeg, MAX_PHOTO_BYTES, sourceDimensions } from "@/lib/listing-photo";

const MAX_HEIC_BYTES = 16 * 1024 * 1024;
type Format = "image/webp" | "image/jpeg";

export async function decodeHeicVariants(
  python: string,
  script: string,
  input: Uint8Array,
  jpegOnly = false,
) {
  if (!isAbsolute(python) || !isAbsolute(script)) throw new Error("Invalid HEIC configuration");
  if (
    input.length < 12 ||
    input.length > MAX_HEIC_BYTES ||
    String.fromCharCode(...input.subarray(4, 8)) !== "ftyp"
  )
    throw new Error("Invalid HEIC input");
  return withPhotoAdmission(async () => {
    const render = async (edge: number, format: Format, quality: number) => {
      requireDecoderHeadroom();
      const bytes = await new Promise<Buffer>((resolve, reject) => {
        const child = execFile(
          python,
          ["-I", script, String(edge), format === "image/webp" ? "WEBP" : "JPEG", String(quality)],
          {
            encoding: "buffer",
            timeout: 20000,
            killSignal: "SIGKILL",
            maxBuffer: MAX_PHOTO_BYTES,
            env: { LANG: "C.UTF-8" },
          },
          (error, stdout) => {
            if (error)
              reject(
                new Error(
                  error.killed || error.signal ? "HEIC decode terminated" : "HEIC decode failed",
                ),
              );
            else resolve(stdout);
          },
        );
        child.stdin?.on("error", () => {
          child.kill("SIGKILL");
        });
        child.stdin?.end(input);
      });
      const output = new Uint8Array(bytes);
      const dimensions = sourceDimensions(output);
      if (
        !dimensions ||
        Math.min(...dimensions) < 1 ||
        Math.max(...dimensions) > edge ||
        !(format === "image/webp" ? cleanWebp(output) : isCleanJpeg(output))
      )
        throw new Error("Unsafe HEIC output");
      return { output, dimensions };
    };
    const formats: Format[] = jpegOnly ? ["image/jpeg"] : ["image/webp", "image/jpeg"];
    for (const format of formats) {
      try {
        const main = await render(2560, format, 82);
        const thumb = await render(640, format, 75);
        const scale = Math.min(1, 640 / Math.max(...main.dimensions));
        if (
          thumb.dimensions.some(
            (value, index) =>
              Math.abs(value - Math.max(1, Math.round(main.dimensions[index]! * scale))) > 1,
          )
        )
          throw new Error("HEIC variant dimensions mismatch");
        return { main: main.output, thumbnail: thumb.output, format };
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message === "HEIC decode terminated" || error.message.startsWith("Decoder memory"))
        )
          throw error;
        // Retry the whole pair in JPEG; never return partially validated variants.
      }
    }
    throw new Error("HEIC image processing failed");
  });
}
