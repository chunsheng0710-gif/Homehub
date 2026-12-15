export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function detectImage(bytes: Uint8Array) {
  if (bytes.length < 12 || bytes.length > MAX_PHOTO_BYTES) return null;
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
      if (!width || !height || width > 4096 || height > 4096) return false;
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

export async function preparePhoto(file: File): Promise<Blob> {
  if (file.size > MAX_PHOTO_BYTES || !PHOTO_TYPES.includes(file.type))
    throw new Error("僅支援 10MB 內 JPEG、PNG、WebP");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (detectImage(bytes) !== file.type) throw new Error("圖片格式不符");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 40000000) throw new Error("圖片尺寸過大");
    const scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法處理圖片");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) => (value ? resolve(value) : reject(new Error("圖片轉換失敗"))),
        "image/jpeg",
        0.85,
      ),
    );
    if (!isCleanJpeg(new Uint8Array(await blob.arrayBuffer()))) throw new Error("圖片驗證失敗");
    return blob;
  } finally {
    bitmap.close();
  }
}
