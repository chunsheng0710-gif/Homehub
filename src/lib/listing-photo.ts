export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const ORIGINAL_PHOTO_BYTES = 150 * 1024 * 1024;
export const DESIGN_MAX_PIXELS = 250000000;
// Conservative mobile gate until device-specific decoding is verified.
export const SAFE_DECODE_PIXELS = 40000000;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MOBILE_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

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
    // Some encoders pad between segments with FF fill bytes. Never edit scan data.
    while (offset + 4 <= bytes.length && bytes[offset + 1] === 255) offset++;
    if (offset + 4 > bytes.length) return null;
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
      while (i + 7 < b.length && b[i] === 255) i++;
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

export class PhotoError extends Error {}
export function photoIssue(error: unknown) {
  return error instanceof PhotoError
    ? error.message
    : "照片處理中斷。請確認檔案已下載到手機，再重試。";
}

function deadline<T>(work: Promise<T>, message: string, discard?: (late: T) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new PhotoError(message));
    }, 15000);
    work.then(
      (value) => {
        clearTimeout(timer);
        if (expired) discard?.(value);
        else resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function read(blob: Blob) {
  try {
    return new Uint8Array(await deadline(blob.arrayBuffer(), "讀取逾時。請先將照片下載到手機。"));
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError("檔案讀取失敗。請先將照片下載到手機。");
  }
}

function draw(
  canvas: HTMLCanvasElement,
  source: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  edge: number,
) {
  if (!safeSourceDimensions([width, height]))
    throw new PhotoError("解碼後尺寸無效或超過 4,000 萬像素。");
  const scale = Math.min(1, edge / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("Canvas 建立失敗。請關閉其他分頁再試。");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
}

async function renderPhoto(
  source: Blob,
  canvas: HTMLCanvasElement,
  edge: number,
  stage: (message: string) => void,
) {
  if (typeof createImageBitmap === "function") {
    stage("解碼圖片");
    try {
      const bitmap = await deadline(
        createImageBitmap(source),
        "圖片解碼逾時。請縮小照片後再試。",
        (late) => late.close?.(),
      );
      try {
        draw(canvas, bitmap, bitmap.width, bitmap.height, edge);
        return;
      } finally {
        bitmap.close?.();
      }
    } catch (error) {
      if (error instanceof PhotoError) throw error;
      canvas.width = canvas.height = 0;
    }
  }
  stage("使用相容模式解碼");
  const image = new Image();
  const url = URL.createObjectURL(source);
  try {
    await deadline(
      new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () =>
          reject(new PhotoError("圖片解碼失敗。請將照片另存為 JPEG 或 PNG 再試。"));
        image.src = url;
      }),
      "相容模式解碼逾時。請縮小照片後再試。",
    );
    draw(canvas, image, image.naturalWidth, image.naturalHeight, edge);
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError("Canvas 繪製失敗。請縮小照片或關閉其他分頁。");
  } finally {
    image.onload = image.onerror = null;
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

// Never repair unsupported scan data. Discard it and encode only freshly drawn pixels.
async function baselineFromPixels(canvas: HTMLCanvasElement, stage: (message: string) => void) {
  if (Math.max(canvas.width, canvas.height) > 1600)
    throw new PhotoError("JPEG 編碼失敗。需縮小後重新編碼。");
  stage("從畫布像素重新編碼 JPEG");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("Canvas 建立失敗。請關閉其他分頁再試。");
  try {
    const { encodePixels } = await deadline(
      import("./vendor/jpeg-encoder.js"),
      "相容編碼器載入逾時。請檢查連線。",
    );
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return await deadline(encodePixels(pixels, MAX_PHOTO_BYTES), "像素重新編碼逾時。請縮小圖片。");
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    if (error instanceof RangeError) throw new PhotoError("壓縮後仍超過 3 MB。請縮小圖片。");
    throw new PhotoError("像素重新編碼失敗。請重新整理或關閉其他分頁。");
  }
}

async function encode(canvas: HTMLCanvasElement, stage: (message: string) => void) {
  let failure = "JPEG 編碼失敗。請關閉其他分頁再試。";
  for (const quality of [0.85, 0.75, 0.65, 0.5]) {
    stage("編碼 JPEG");
    let blob: Blob | null = null;
    try {
      blob = await deadline(
        new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality)),
        "JPEG 編碼逾時。請縮小照片後再試。",
      );
    } catch (error) {
      if (error instanceof PhotoError) throw error;
    }
    let bytes: Uint8Array;
    if (blob?.type === "image/jpeg" && blob.size) {
      if (blob.size > MAX_PHOTO_BYTES) {
        failure = "壓縮後仍超過 3 MB。請縮小照片。";
        continue;
      }
      bytes = await read(blob);
    } else {
      // Bound the extra base64 allocation on devices where toBlob returns null.
      if (canvas.width * canvas.height > 3200000) break;
      stage("使用相容模式編碼 JPEG");
      try {
        const url = canvas.toDataURL("image/jpeg", quality);
        const prefix = "data:image/jpeg;base64,";
        if (!url.startsWith(prefix)) break;
        if (url.length - prefix.length > (4 * MAX_PHOTO_BYTES) / 3) {
          failure = "壓縮後仍超過 3 MB。請縮小照片。";
          continue;
        }
        bytes = Uint8Array.from(atob(url.slice(prefix.length)), (c) => c.charCodeAt(0));
      } catch {
        break;
      }
    }
    stage("檢查 JPEG 結構與中繼資料");
    let clean = normalizeCanvasJpeg(bytes);
    if (!clean && detectImage(bytes) === "image/jpeg") {
      const fresh = await baselineFromPixels(canvas, stage);
      stage("驗證重新編碼的 JPEG");
      if (!isCleanJpeg(fresh)) throw new PhotoError("重新編碼後的 JPEG 安全檢查失敗，已停止上傳。");
      clean = fresh;
    }
    if (!clean) {
      failure = "JPEG 安全檢查失敗。瀏覽器輸出不符合安全格式，請改用其他照片。";
      continue;
    }
    const size = sourceDimensions(clean);
    if (!size || size[0] !== canvas.width || size[1] !== canvas.height) {
      failure = "JPEG 尺寸驗證失敗。請重新匯出照片。";
      continue;
    }
    return new Blob([new Uint8Array(clean)], { type: "image/jpeg" });
  }
  throw new PhotoError(failure);
}

// Candidate decoder injection is explicit; production callers supply no decoder.
export async function preparePhoto(
  file: File,
  decodeHeif?: (source: Blob) => Promise<Blob>,
  stage: (message: string) => void = () => {},
): Promise<Blob> {
  stage("檢查檔案格式");
  // No production HEIF decoder is enabled until device and runtime acceptance.
  if (/^image\/(heic|heif)(-sequence)?$/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    if (!decodeHeif) throw new PhotoError("目前尚未支援 HEIC／HEIF，請先轉為 JPEG、PNG 或 WebP");
    if (file.size < 12 || file.size > 16 * 1024 * 1024) throw new PhotoError("HEIC 尺寸超限");
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (String.fromCharCode(...header.slice(4, 8)) !== "ftyp")
      throw new PhotoError("HEIC 格式不符");
    const converted = await decodeHeif(file);
    if (converted.type !== "image/jpeg" || converted.size > MAX_PHOTO_BYTES)
      throw new PhotoError("HEIC 轉換結果不符");
    const bytes = new Uint8Array(await converted.arrayBuffer());
    if (!isCleanJpeg(bytes)) throw new PhotoError("HEIC 轉換結果不安全");
    return converted;
  }
  const declared = file.type.toLowerCase();
  const generic = declared === "" || declared === "application/octet-stream";
  const mime = declared === "image/jpg" ? "image/jpeg" : declared;
  if (!file.size) throw new PhotoError("照片是空檔案，請重新選取。");
  if (file.size > ORIGINAL_PHOTO_BYTES) throw new PhotoError("原始照片超過150MB。");
  if (!generic && !PHOTO_TYPES.includes(mime))
    throw new PhotoError("照片格式不支援，請選 JPEG、PNG 或 WebP。");
  const header = await read(file.slice(0, 1024 * 1024));
  const detected = detectImage(header, ORIGINAL_PHOTO_BYTES);
  if (!detected || (!generic && detected !== mime))
    throw new PhotoError("圖片格式不符。請確認檔案完整，且未更改副檔名。");
  const dimensions = sourceDimensions(header);
  if (!dimensions) throw new PhotoError("無法讀取圖片尺寸。請重新匯出 JPEG 或 PNG。");
  if (!safeSourceDimensions(dimensions))
    throw new PhotoError("圖片超過目前安全解碼限制（4,000 萬像素）或尺寸無效。");
  const source = file.slice(0, file.size, detected);
  const canvas = document.createElement("canvas");
  for (const edge of [2560, 1600]) {
    try {
      await renderPhoto(source, canvas, edge, stage);
      return await encode(canvas, stage);
    } catch (error) {
      if (
        edge === 1600 ||
        Math.max(...dimensions) <= 1600 ||
        !(error instanceof PhotoError) ||
        !/^Canvas |^JPEG 編碼失敗|^壓縮後/.test(error.message)
      )
        throw error;
      stage("縮小圖片後重試");
    } finally {
      canvas.width = canvas.height = 0;
    }
  }
  throw new PhotoError("無法安全壓縮圖片");
}
