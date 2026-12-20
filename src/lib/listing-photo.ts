export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const ORIGINAL_PHOTO_BYTES = 150 * 1024 * 1024;
export const DESIGN_MAX_PIXELS = 250000000;
// Conservative mobile gate until device-specific decoding is verified.
export const SAFE_DECODE_PIXELS = 40000000;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MOBILE_PHOTO_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

export function detectImage(bytes: Uint8Array, limit = MAX_PHOTO_BYTES) {
  if (bytes.length < 12 || bytes.length > limit) return null;
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return "image/png";
  const text = (start: number) => String.fromCharCode(...bytes.slice(start, start + 4));
  if (text(0) === "RIFF" && text(8) === "WEBP") return "image/webp";
  return null;
}

// Strict baseline JPEG structural gate. Reject EXIF, XMP, ICC, comments, trailing bytes,
// progressive frames and nonstandard APP segments. Not a full entropy decoder.
export function isCleanJpeg(b: Uint8Array): boolean {
  if (detectImage(b) !== "image/jpeg") return false;
  let i = 2;
  let frame = false;
  let tables = false;
  let huffman = false;
  while (i + 4 <= b.length) {
    if (b[i++] !== 255) return false;
    const marker = b[i++];
    const length = (b[i]! << 8) | b[i + 1]!;
    if (length < 2 || i + length > b.length) return false;
    if (marker === 0xe0) {
      if (length !== 16 || String.fromCharCode(...b.slice(i + 2, i + 7)) !== "JFIF\0") return false;
      if (b[i + 14] !== 0 || b[i + 15] !== 0) return false;
    } else if (marker === 0xc0) {
      if (frame || length < 11 || b[i + 2] !== 8) return false;
      const height = (b[i + 3]! << 8) | b[i + 4]!;
      const width = (b[i + 5]! << 8) | b[i + 6]!;
      if (!width || !height || width > 2560 || height > 2560) return false;
      frame = true;
    } else if (marker === 0xdb) {
      tables = true;
    } else if (marker === 0xc4) {
      huffman = true;
    } else if (marker === 0xda) {
      if (!frame || !tables || !huffman) return false;
      i += length;
      const start = i;
      while (i < b.length - 1) {
        if (b[i++] !== 255) continue;
        const next = b[i++];
        if (next === 0 || (next! >= 0xd0 && next! <= 0xd7)) continue;
        return next === 0xd9 && i === b.length && i > start + 2;
      }
      return false;
    } else {
      return false;
    }
    i += length;
  }
  return false;
}

// Canvas encoders may add EXIF, ICC, or other metadata even to freshly drawn pixels.
// Normalize only the browser's freshly encoded JPEG, never the original upload or server input.
// Preserve baseline image segments and entropy verbatim; the original strict gate still applies.
export function normalizeCanvasJpeg(bytes: Uint8Array): Uint8Array | null {
  if (detectImage(bytes) !== "image/jpeg") return null;
  if (isCleanJpeg(bytes)) return bytes;
  const output = new Uint8Array(bytes.length);
  output.set(bytes.subarray(0, 2));
  let offset = 2;
  let written = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 255) return null;
    const marker = bytes[offset + 1]!;
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    if (marker === 0xda) {
      output.set(bytes.subarray(offset), written);
      written += bytes.length - offset;
      const clean = output.slice(0, written);
      return isCleanJpeg(clean) ? clean : null;
    }
    // Retain JFIF and reject Adobe color-transform markers rather than reinterpret pixels.
    if ((marker >= 0xe1 && marker <= 0xed) || marker === 0xef || marker === 0xfe) {
      offset = end;
      continue;
    }
    if (![0xe0, 0xc0, 0xdb, 0xc4].includes(marker)) return null;
    output.set(bytes.subarray(offset, end), written);
    written += end - offset;
    offset = end;
  }
  return null;
}

// Read bounded headers before invoking the browser decoder. Unknown formats fail closed.
export function sourceDimensions(b: Uint8Array): [number, number] | null {
  const type = detectImage(b, ORIGINAL_PHOTO_BYTES);
  if (type === "image/png" && b.length >= 24) {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (String.fromCharCode(...b.slice(12, 16)) !== "IHDR") return null;
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (type === "image/jpeg") {
    let i = 2;
    while (i + 8 < b.length) {
      if (b[i++] !== 255) return null;
      const marker = b[i++];
      const size = (b[i]! << 8) | b[i + 1]!;
      if (size < 2 || i + size > b.length) return null;
      if (marker === 192 || marker === 194) {
        if (size < 8) return null;
        return [(b[i + 5]! << 8) | b[i + 6]!, (b[i + 3]! << 8) | b[i + 4]!];
      }
      if (marker === 218 || marker === 217) return null;
      i += size;
    }
  }
  if (type === "image/webp" && b.length >= 30) {
    const chunk = String.fromCharCode(...b.slice(12, 16));
    if (chunk === "VP8X" && !(b[20]! & 2)) {
      return [
        1 + b[24]! + (b[25]! << 8) + (b[26]! << 16),
        1 + b[27]! + (b[28]! << 8) + (b[29]! << 16),
      ];
    }
    if (chunk === "VP8 " && b[23] === 157 && b[24] === 1 && b[25] === 42) {
      return [(b[26]! | (b[27]! << 8)) & 16383, (b[28]! | (b[29]! << 8)) & 16383];
    }
    if (chunk === "VP8L" && b[20] === 47) {
      return [
        1 + (b[21]! | ((b[22]! & 63) << 8)),
        1 + ((b[22]! >> 6) | (b[23]! << 2) | ((b[24]! & 15) << 10)),
      ];
    }
  }
  return null;
}

export function safeSourceDimensions(dimensions: [number, number] | null): boolean {
  return Boolean(
    dimensions &&
    dimensions[0] > 0 &&
    dimensions[1] > 0 &&
    dimensions[0] * dimensions[1] <= SAFE_DECODE_PIXELS,
  );
}

// Candidate decoder injection is explicit; production callers supply no decoder.
export async function preparePhoto(
  file: File,
  decodeHeif?: (source: Blob) => Promise<Blob>,
): Promise<Blob> {
  // No production HEIF decoder is enabled until device and runtime acceptance.
  if (/^image\/(heic|heif)(-sequence)?$/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    if (!decodeHeif) throw new Error("目前尚未支援 HEIC／HEIF，請先轉為 JPEG、PNG 或 WebP");
    if (file.size < 12 || file.size > 16 * 1024 * 1024) throw new Error("HEIC 尺寸超限");
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (String.fromCharCode(...header.slice(4, 8)) !== "ftyp") throw new Error("HEIC 格式不符");
    const converted = await decodeHeif(file);
    if (converted.type !== "image/jpeg" || converted.size > MAX_PHOTO_BYTES)
      throw new Error("HEIC 轉換結果不符");
    const bytes = new Uint8Array(await converted.arrayBuffer());
    if (!isCleanJpeg(bytes)) throw new Error("HEIC 轉換結果不安全");
    return converted;
  }
  const declared = file.type.toLowerCase();
  const generic = declared === "" || declared === "application/octet-stream";
  const mime = declared === "image/jpg" ? "image/jpeg" : declared;
  if (file.size > ORIGINAL_PHOTO_BYTES || (!generic && !PHOTO_TYPES.includes(mime)))
    throw new Error("照片格式不支援或超過150MB");
  const header = new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer());
  const detected = detectImage(header, ORIGINAL_PHOTO_BYTES);
  if (!detected || (!generic && detected !== mime)) throw new Error("圖片格式不符");
  const dimensions = sourceDimensions(header);
  if (!safeSourceDimensions(dimensions)) throw new Error("圖片超過目前安全解碼限制");
  const bitmap = await createImageBitmap(file.slice(0, file.size, detected));
  try {
    if (!safeSourceDimensions([bitmap.width, bitmap.height])) throw new Error("圖片尺寸過大");
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法處理圖片");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.75, 0.65, 0.5]) {
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(new Error("圖片轉換失敗"))),
          "image/jpeg",
          quality,
        ),
      );
      if (blob.type !== "image/jpeg" || blob.size > MAX_PHOTO_BYTES) continue;
      const clean = normalizeCanvasJpeg(new Uint8Array(await blob.arrayBuffer()));
      const size = clean && sourceDimensions(clean);
      if (clean && size && size[0] === canvas.width && size[1] === canvas.height)
        return new Blob([new Uint8Array(clean)], { type: "image/jpeg" });
    }
    throw new Error("無法安全壓縮圖片");
  } finally {
    bitmap.close();
  }
}
