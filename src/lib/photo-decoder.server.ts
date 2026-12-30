import { detectImage, isCleanJpeg, MAX_PHOTO_BYTES, sourceDimensions } from "@/lib/listing-photo";

type Format = "image/webp" | "image/jpeg";
export type ImagesBinding = {
  exclusive?<T>(work: (serial: ImagesBinding) => Promise<T>): Promise<T>;
  input(stream: ReadableStream<Uint8Array>): {
    transform(options: { width: number; height: number; fit: "scale-down" }): {
      output(options: { format: Format; quality: number }): Promise<{ response(): Response }>;
    };
  };
};

export function cleanWebp(bytes: Uint8Array): boolean {
  if (detectImage(bytes) !== "image/webp") return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) return false;
  let image = false;
  let i = 12;
  while (i + 8 <= bytes.length) {
    const name = String.fromCharCode(...bytes.slice(i, i + 4));
    const size = view.getUint32(i + 4, true);
    if (i + 8 + size + (size % 2) > bytes.length) return false;
    if (name === "VP8X") {
      if (i !== 12 || size !== 10 || (bytes[i + 8]! & 0xef) !== 0) return false;
    } else if (name === "VP8 " || name === "VP8L") {
      if (image || size === 0) return false;
      image = true;
    } else if (name !== "ALPH" || image) {
      return false;
    }
    i += 8 + size + (size % 2);
  }
  return image && i === bytes.length;
}

async function boundedBody(response: Response): Promise<Uint8Array> {
  if (!response.ok || !response.body) throw new Error("Image transform failed");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_PHOTO_BYTES) throw new Error("Image output too large");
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
  return bytes;
}

export async function transformVariants(binding: ImagesBinding, input: Uint8Array) {
  if (!isCleanJpeg(input)) throw new Error("Invalid upload input");
  const source = sourceDimensions(input);
  if (!source) throw new Error("Invalid source dimensions");
  const renderPair = (serial: ImagesBinding) => renderVariants(serial, input, source);
  return binding.exclusive ? binding.exclusive(renderPair) : renderPair(binding);
}
async function renderVariants(binding: ImagesBinding, input: Uint8Array, source: [number, number]) {
  const failures: unknown[] = [];
  for (const format of ["image/webp", "image/jpeg"] as const) {
    try {
      const render = async (edge: number, quality: number) => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(input));
            controller.close();
          },
        });
        const output = await binding
          .input(stream)
          .transform({ width: edge, height: edge, fit: "scale-down" })
          .output({ format, quality });
        const bytes = await boundedBody(output.response());
        const dimensions = sourceDimensions(bytes);
        const scale = Math.min(1, edge / Math.max(...source));
        const expected = source.map((value) => Math.max(1, Math.round(value * scale)));
        if (
          !dimensions ||
          Math.min(...dimensions) <= 0 ||
          Math.max(...dimensions) > edge ||
          dimensions.some((value, index) => Math.abs(value - expected[index]!) > 1) ||
          !(format === "image/webp" ? cleanWebp(bytes) : isCleanJpeg(bytes))
        )
          throw new Error("Unsafe image output");
        return bytes;
      };
      const main = await render(2560, 82);
      const thumbnail = await render(640, 75);
      return { main, thumbnail, format };
    } catch (error) {
      // Neither changing codec nor re-entering the queue can resolve an admission failure.
      if (
        error instanceof Error &&
        (error.message.startsWith("Decoder memory") ||
          error.message === "Decoder queue timeout" ||
          error.message === "HEIC decoder busy")
      )
        throw error;
      failures.push(error);
      // Retry both variants in JPEG, never store partially validated output.
    }
  }
  throw new Error("Image processing failed", { cause: new AggregateError(failures) });
}
